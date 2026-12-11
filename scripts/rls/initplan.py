#!/usr/bin/env python3
"""Row-rule (RLS) role checks evaluated once per query instead of once per row.

  generate <policies.json> <out.sql>   write ALTER POLICY statements that wrap auth.uid() and constant-argument
                                       role helpers (has_role, is_customer_ops, ...) in (SELECT ...). Logic is untouched.
  verify <before.json> <after.json>    prove nothing but the wrappers changed: same policies, commands, roles and,
                                       once wrappers are stripped, the same expressions.
  selftest                             unit checks for the rewriter.

policies.json is: select json_agg(json_build_object('t',tablename,'p',policyname,'cmd',cmd,'roles',roles,
  'permissive',permissive,'q',qual,'w',with_check)) from pg_policies where schemaname='public'
"""
import json, re, sys

UID = "\u00a7UID\u00a7"
WRAPPED_UID = "( SELECT auth.uid() AS uid)"
# Arguments that never depend on the row: the caller's id, quoted constants (optionally cast), numbers.
CONST_ARG = r"(?:%s|'[^']*'(?:::[a-z_][a-z0-9_ .]*)?|\d+)" % re.escape(UID)
CALL = re.compile(r"(?<![A-Za-z0-9_.])((?:public\.)?[a-z_][a-z0-9_]*)\((%s(?:, %s)*)\)" % (CONST_ARG, CONST_ARG))
SKIP = {"coalesce", "nullif", "lower", "upper", "btrim", "trim", "length", "any", "all", "array", "exists", "now"}


def rewrite(expr):
    if expr is None:
        return None
    s = expr.replace(WRAPPED_UID, UID)
    s = re.sub(r"\(\s*SELECT\s+auth\.uid\(\)\s*\)", UID, s, flags=re.I)
    s = s.replace("auth.uid()", UID)
    out, pos = [], 0
    for m in CALL.finditer(s):
        name, args = m.group(1), m.group(2)
        bare = name.split(".")[-1]
        if bare in SKIP or UID not in args:
            continue
        before, after = s[:m.start()], s[m.end():]
        if re.search(r"\(\s*SELECT\s+$", before, flags=re.I) and re.match(r"\s+AS\s+%s\)" % re.escape(bare), after):
            continue  # already evaluated once per query
        out.append(s[pos:m.start()])
        out.append("( SELECT %s(%s) AS %s)" % (name, args, bare))
        pos = m.end()
    out.append(s[pos:])
    return "".join(out).replace(UID, WRAPPED_UID)


def normalize(expr):
    """The expression with every once-per-query wrapper removed, for comparing logic only."""
    if expr is None:
        return None
    s = expr
    for _ in range(4):
        s = re.sub(r"\(\s*SELECT\s+auth\.uid\(\)(?:\s+AS\s+uid)?\s*\)", "auth.uid()", s, flags=re.I)
        s = re.sub(r"\(\s*SELECT\s+((?:public\.)?[a-z_][a-z0-9_]*\((?:[^()]|\([^()]*\))*\))\s+AS\s+[a-z_][a-z0-9_]*\s*\)", r"\1", s, flags=re.I)
    return re.sub(r"\s+", " ", s).strip()


def generate(policies):
    stmts = []
    for p in policies:
        q, w = rewrite(p["q"]), rewrite(p["w"])
        if q == p["q"] and w == p["w"]:
            continue
        assert normalize(q) == normalize(p["q"]) and normalize(w) == normalize(p["w"]), (p["t"], p["p"])
        parts = ['ALTER POLICY "%s" ON public."%s"' % (p["p"].replace('"', '""'), p["t"])]
        if q is not None and q != p["q"]:
            parts.append("  USING (%s)" % q)
        if w is not None and w != p["w"]:
            parts.append("  WITH CHECK (%s)" % w)
        stmts.append("\n".join(parts) + ";")
    return stmts


def verify(before, after):
    key = lambda p: (p["t"], p["p"])
    b, a = {key(p): p for p in before}, {key(p): p for p in after}
    problems = []
    if set(b) != set(a):
        problems.append("policy set differs: missing %s, new %s" % (sorted(set(b) - set(a))[:5], sorted(set(a) - set(b))[:5]))
    changed = 0
    for k in set(b) & set(a):
        for f in ("cmd", "roles", "permissive"):
            if b[k][f] != a[k][f]:
                problems.append("%s: %s changed" % (k, f))
        for f in ("q", "w"):
            if normalize(b[k][f]) != normalize(a[k][f]):
                problems.append("%s: %s logic changed" % (k, f))
        if b[k]["q"] != a[k]["q"] or b[k]["w"] != a[k]["w"]:
            changed += 1
    still = sum(1 for p in after if rewrite(p["q"]) != p["q"] or rewrite(p["w"]) != p["w"])
    return problems, changed, still


def selftest():
    r = rewrite("(has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))")
    assert r == "(( SELECT has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) AS has_role) OR ( SELECT has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) AS has_role))", r
    done = "(( SELECT has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) AS has_role) OR (user_id = ( SELECT auth.uid() AS uid)))"
    assert rewrite(done) == done
    assert rewrite("(NOT ( SELECT is_customer_ops(auth.uid()) AS is_customer_ops))") == "(NOT ( SELECT is_customer_ops(( SELECT auth.uid() AS uid)) AS is_customer_ops))"
    assert rewrite("(auth.uid() = user_id)") == "(( SELECT auth.uid() AS uid) = user_id)"
    # A helper that reads the row is left alone; only the caller's id inside it is wrapped.
    assert rewrite("can_see_project(auth.uid(), project_id)") == "can_see_project(( SELECT auth.uid() AS uid), project_id)"
    assert rewrite("(id = get_vendor_id_for_user(auth.uid()))") == "(id = ( SELECT get_vendor_id_for_user(( SELECT auth.uid() AS uid)) AS get_vendor_id_for_user))"
    sub = "(EXISTS ( SELECT 1\n   FROM c\n  WHERE ((c.id = m.conversation_id) AND (c.user_id = auth.uid()))))"
    assert normalize(rewrite(sub)) == normalize(sub) and "( SELECT auth.uid() AS uid)" in rewrite(sub)
    assert rewrite("true") == "true" and rewrite(None) is None
    for e in (r, done, sub):
        assert rewrite(rewrite(e)) == rewrite(e)  # running it twice changes nothing more
    print("selftest ok")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "selftest":
        selftest()
    elif cmd == "generate":
        policies = json.load(open(sys.argv[2]))
        stmts = generate(policies)
        header = ("-- Phase 15, part 3 (NOT APPLIED). Generated by scripts/rls/initplan.py from the live rules.\n"
                  "-- Each statement only wraps auth.uid() and constant-argument role helpers in (SELECT ...), so they are\n"
                  "-- evaluated once per query instead of once per row. Commands, roles and logic are unchanged\n"
                  "-- (checked per policy when generating; prove it again after applying with: initplan.py verify).\n"
                  "-- %d of %d policies change.\n\n" % (len(stmts), len(policies)))
        open(sys.argv[3], "w").write(header + "\n".join(stmts) + "\n")
        print("%d of %d policies rewritten" % (len(stmts), len(policies)))
    elif cmd == "verify":
        problems, changed, still = verify(json.load(open(sys.argv[2])), json.load(open(sys.argv[3])))
        print("policies whose text changed: %d; still unwrapped: %d; problems: %d" % (changed, still, len(problems)))
        for p in problems[:40]:
            print("  PROBLEM", p)
        sys.exit(1 if problems else 0)
    else:
        print(__doc__)
        sys.exit(2)
