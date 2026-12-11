// One Claude turn through the Lovable AI gateway (Messages surface), read as a stream to its end.
import { streamMessage } from 'npm:@lovable.dev/ai-gateway@0.2.1';
import type {} from '../_shared/ai-gateway/models.d.ts';
import { MODELS, type Audience } from '../_shared/aiAssistant.ts';

export type ToolDef = { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean } };
export type TextBlock = { type: 'text'; text: string };
export type ToolUseBlock = { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };
export type ToolResultBlock = { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };
export type Msg = { role: 'user' | 'assistant'; content: string | (TextBlock | ToolUseBlock | ToolResultBlock)[] };
export type Turn = { blocks: (TextBlock | ToolUseBlock)[]; stop: string | null; input: number; output: number };

export async function claudeTurn(audience: Audience, system: string, messages: Msg[], tools: ToolDef[], allowTools: boolean): Promise<Turn> {
  const base = { max_tokens: 1500, system, messages, ...(tools.length ? { tools, tool_choice: allowTools ? { type: 'auto' as const } : { type: 'none' as const } } : {}) };
  const stream = audience === 'staff'
    ? await streamMessage({ model: 'anthropic/claude-sonnet-5-5', ...base })
    : await streamMessage({ model: 'anthropic/claude-haiku-5-5', ...base });
  const blocks: (TextBlock | ToolUseBlock)[] = [], json: Record<number, string> = {};
  let stop: string | null = null, input = 0, output = 0;
  for await (const e of stream) {
    if (e.type === 'message_start') { const u = e.message.usage; input += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0); }
    else if (e.type === 'content_block_start') {
      const b = e.content_block;
      if (b.type === 'text') blocks[e.index] = { type: 'text', text: b.text ?? '' };
      else if (b.type === 'tool_use') { blocks[e.index] = { type: 'tool_use', id: b.id, name: b.name, input: {} }; json[e.index] = ''; }
    } else if (e.type === 'content_block_delta') {
      const b = blocks[e.index];
      if (e.delta.type === 'text_delta' && b?.type === 'text') b.text += e.delta.text;
      else if (e.delta.type === 'input_json_delta') json[e.index] = (json[e.index] ?? '') + e.delta.partial_json;
    } else if (e.type === 'message_delta') { stop = e.delta.stop_reason ?? stop; output += e.usage?.output_tokens ?? 0; }
  }
  const done = blocks.filter(Boolean);
  for (const [i, raw] of Object.entries(json)) {
    const b = blocks[Number(i)];
    if (b?.type === 'tool_use') { try { const v = raw ? JSON.parse(raw) : {}; b.input = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { b.input = {}; } }
  }
  return { blocks: done, stop, input, output };
}
export const MODEL_FOR = MODELS;
