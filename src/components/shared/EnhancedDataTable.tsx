import { Children, isValidElement, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createPortal } from 'react-dom';
import { useUserRole } from '@/hooks/useUserRole';
import { CARD_HOLD_MS, cancelCardHold, canEditSelection } from '@/lib/cardInteraction';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Checkbox } from "@/components/ui/checkbox";
import { IndeterminateCheckbox } from "@/components/ui/indeterminate-checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  ArrowUp, ArrowDown, ArrowUpDown, GripVertical, Search, Filter, Rows3, Rows4, Maximize2, Minimize2,
  Settings2, Columns3, Download, ChevronLeft, ChevronRight, X,
} from "lucide-react";
import { ColumnHeaderMenu, ColumnConfig } from "./ColumnHeaderMenu";
import { useTablePreferences } from "@/hooks/useTablePreferences";
import { useSessionState } from "@/hooks/useSessionState";
import { useTransientSelection } from "@/hooks/useTransientSelection";
import { useViewportGrid } from "@/hooks/useViewportGrid";
import { gridColumnWidths } from "@/lib/gridSizing";
import { useIsMobile } from '@/hooks/use-mobile';

export interface EnhancedColumn<T> {
  key: keyof T | string;
  header: string;
  render?: (item: T) => React.ReactNode;
  className?: string;
  sortable?: boolean;
  filterable?: boolean;
  getValue?: (item: T) => string | number | null;
  /** Hide column at specific breakpoints: 'sm' | 'md' | 'lg' | 'xl' */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl';
  /** Exclude from XLSX/CSV export (e.g. action columns). */
  noExport?: boolean;
  /** Freeze this column instead of the first visible column. */
  frozen?: boolean;
  /** Initial width in px; columns are resizable from the header edge. */
  width?: number;
  /** Off on first load; still listed in the Columns menu so users can turn it on. */
  defaultHidden?: boolean;
  /** Let the cell wrap onto more lines instead of cutting text off. */
  wrap?: boolean;
  /** Use the requested width exactly (no name cap, header or action minimum). */
  wide?: boolean;
  /** Takes the spare width instead of the last data column. */
  flex?: boolean;
  /** Right-align numbers and times. */
  align?: 'right';
}

interface EnhancedDataTableProps<T> {
  onEdit?: (item: T) => void;
  onAdd?: () => void;
  entityName?: string;
  rowMenu?: (item: T) => React.ReactNode;
  onSetActive?: (items: T[], active: boolean) => Promise<unknown>;
  canSetActive?: (item: T) => boolean;
  tableId: string;
  data: T[];
  columns: EnhancedColumn<T>[];
  onRowClick?: (item: T) => void;
  /** Optional compact phone row body (replaces the default phone card fields). */
  mobileCard?: (item: T) => React.ReactNode;
  rowHref?: (item: T) => string;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  compact?: boolean;
  defaultSortKey?: string;
  defaultSortDirection?: 'asc' | 'desc';
  latestSortKey?: string;
  /** false keeps the "Latest" pill but opens on defaultSortKey instead of forcing newest-first. */
  latestSortOnMount?: boolean;
  /** The rows already arrive in the order to show (sorted by the server across every page): column sorting is not applied. */
  keepOrder?: boolean;
  /** Rows returning true stay above others regardless of column sort (stable). */
  pinFirst?: (item: T) => boolean;
  /** Instant search box top-left (default true). */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Extra controls rendered next to the search box. */
  toolbar?: React.ReactNode;
  filterContent?: React.ReactNode;
  searchValue?: string;
  /** false when rows are already server-searched; skips the local text re-filter. */
  localSearch?: boolean;
  onSearchChange?: (value: string) => void;
  /** Bulk actions bar content shown while rows are selected. */
  bulkActions?: (selected: T[], clear: () => void) => React.ReactNode;
  primaryBulkActions?: (selected: T[], clear: () => void) => React.ReactNode;
  /** Return a reason to show a warning dot (e.g. missing phone/signature). */
  attention?: (item: T) => string | null | undefined;
  /** File name stem for XLSX/CSV export (enables footer export). */
  exportName?: string;
  /** Rows per page (default 50). Use 0 to disable paging. */
  defaultPageSize?: number;
  /** Max height of the scroll area (sticky header). */
  maxHeight?: string;
  fillViewport?: boolean;
  /** Taller rows (about 56px) with wider column spacing. */
  roomy?: boolean;
  /** Compact rows (32px); the density button switches to 44px. */
  snug?: boolean;
  /** No inner scroll box: the grid grows with its rows and the header sticks under the page header while the page scrolls. */
  pageScroll?: boolean;
  /** Collapsible groups with counts. `order` lists group keys first to last; others follow A–Z. */
  groupBy?: { key: (item: T) => string; label?: (key: string) => string; order?: string[] } | null;
  emptyText?: string;
  /** Quick filter pills above the grid (page owns the filter logic). */
  quickFilters?: { value: string; label: string; count?: number }[];
  quickFilter?: string;
  onQuickFilterChange?: (value: string) => void;
}

/** Colored status pill used across grids (ACTIVE green etc.). */
export function StatusPill({ value }: { value: string | null | undefined }) {
  const v = String(value ?? "").toLowerCase();
  const tone =
    /^(active|approved|open|in[_ ]camp|signed|ok|completed|paid|assigned|available)$/.test(v) ? "bg-success/15 text-success border-success/30"
    : /^(pending|draft|requested|in[_ ]progress|partial|on[_ ]hold|late)$/.test(v) ? "bg-warning/15 text-warning border-warning/30"
    : /^(inactive|closed|terminated|denied|rejected|void|demobilized|do[_ ]not[_ ]hire|checked[_ ]out|expired)$/.test(v) ? "bg-destructive/10 text-destructive border-destructive/30"
    : "bg-muted text-muted-foreground border-border";
  if (!v) return null;
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize whitespace-nowrap", tone)}>{String(value).replace(/_/g, " ")}</span>;
}

function SortableHeader({ id, children, className, width, onResize, left }: { left?: number; id: string; children: React.ReactNode; className?: string; width?: number; onResize: (w: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const ref = useRef<HTMLTableCellElement | null>(null);
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX; const startW = ref.current?.offsetWidth ?? 120;
    const move = (ev: PointerEvent) => onResize(Math.max(48, startW + ev.clientX - startX));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return (
    <th
      ref={(n) => { setNodeRef(n); ref.current = n; }}
      style={{ transform: CSS.Transform.toString(transform), transition, width, minWidth: width, maxWidth: width, left }}
      className={cn("group relative text-left align-middle", className, isDragging && "opacity-50")}
      {...attributes}
    >
      <div className="flex items-center gap-1 pr-1">
        <div {...listeners} className="absolute left-0.5 top-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity" aria-label="Drag column">
          <GripVertical className="h-3 w-3 text-muted-foreground" />
        </div>
        {children}
      </div>
      <span onPointerDown={startResize} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" role="separator" aria-label={`Resize ${id}`} />
    </th>
  );
}

function SortableColumnItem({ id, header, checked, disabled, onToggle }: { id: string; header: string; checked: boolean; disabled: boolean; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted", isDragging && "bg-muted shadow-sm z-10")}>
    <button type="button" className="cursor-grab text-muted-foreground touch-none" aria-label={`Drag to reorder ${header}`} {...attributes} {...listeners}><GripVertical className="h-3.5 w-3.5" /></button>
    <Checkbox id={`col-${id}`} checked={checked} disabled={disabled} onCheckedChange={onToggle} aria-label={`Show ${header}`} />
    <label htmlFor={`col-${id}`} className="flex-1 truncate cursor-pointer">{header}</label>
  </li>;
}
function ColumnsPopover({ columns, order, visible, visibleCount, onToggle, onReorder, onResetWidths }: { columns: { key: string; header: string }[]; order: string[]; visible: string[]; visibleCount: number; onToggle: (k: string) => void; onReorder: (o: string[]) => void; onResetWidths?: () => void }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const items = order.map(k => columns.find(c => c.key === k)).filter((c): c is { key: string; header: string } => !!c);
  return <Popover>
    <PopoverTrigger asChild><Button variant="outline" size="sm" className="h-8 text-xs" aria-label="Columns"><Columns3 className="h-3.5 w-3.5 mr-1" />Columns</Button></PopoverTrigger>
    <PopoverContent align="end" className="w-64 p-2">
      <p className="px-1.5 pb-1 text-xs font-medium text-muted-foreground">Show and drag to reorder</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && active.id !== over.id) onReorder(arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id)))); }}>
        <SortableContext items={items.map(c => c.key)} strategy={verticalListSortingStrategy}>
          <ul className="max-h-80 overflow-auto" aria-label="Columns">{items.map(c => { const on = visible.includes(c.key); return <SortableColumnItem key={c.key} id={c.key} header={c.header} checked={on} disabled={on && visibleCount === 1} onToggle={() => onToggle(c.key)} />; })}</ul>
        </SortableContext>
      </DndContext>
      {onResetWidths && <Button variant="ghost" size="sm" className="mt-1 w-full h-7 text-xs" onClick={onResetWidths}>Reset widths</Button>}
    </PopoverContent>
  </Popover>;
}

const cellText = <T,>(item: T, column: EnhancedColumn<T>) => {
  const v = column.getValue ? column.getValue(item) : (item as Record<string, unknown>)[String(column.key)];
  return v == null ? "" : typeof v === "object" ? "" : String(v);
};
function existingMenu(node:React.ReactNode):React.ReactNode {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{children?:React.ReactNode}>(child)) continue;
    if (child.type === DropdownMenuContent) return child.props.children;
    const nested = existingMenu(child.props.children);
    if (nested) return nested;
  }
  return null;
}

export function EnhancedDataTable<T extends { id: string | number }>({
  onEdit, onAdd, entityName = 'record', rowMenu, onSetActive, canSetActive,
  tableId,
  data,
  columns,
  mobileCard, onRowClick,
  rowHref,
  selectable = true,
  selectedIds: controlledIds,
  onSelectionChange: controlledSelection,
  defaultSortKey,
  defaultSortDirection = 'desc',
  latestSortKey,
  latestSortOnMount = true,
  keepOrder = false,
  pinFirst,
  searchable = true,
  searchPlaceholder = "Search all columns…",
  toolbar, filterContent, searchValue, onSearchChange, localSearch = true,
  bulkActions,
  primaryBulkActions,
  attention,
  exportName,
  defaultPageSize = 50,
  maxHeight = "70vh",
  fillViewport = false,
  roomy = false, snug = false, pageScroll = false, groupBy = null,
  emptyText = "No results found",
  quickFilters, quickFilter, onQuickFilterChange,
}: EnhancedDataTableProps<T>) {
  const mobile = useIsMobile();
  const navigate = useNavigate();
  const { isAdmin, isManager } = useUserRole();
  const manager = isAdmin || isManager;
  const [menu, setMenu] = useState<{item:T; x:number; y:number} | null>(null);
  const [busy, setBusy] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef({x:0,y:0});
  const suppressClick = useRef(false);
  const cancelHold = () => { if (hold.current) clearTimeout(hold.current); hold.current = null; };
  useEffect(() => { window.addEventListener('scroll', cancelHold, true); return () => { cancelHold(); window.removeEventListener('scroll', cancelHold, true); }; }, []);
  const defaultColumnKeys = columns.map(col => String(col.key));
  const defaultVisibleKeys = columns.filter(col => !col.defaultHidden).map(col => String(col.key));
  const { preferences, setSort, toggleColumnVisibility, setColumnOrder, setColumnFilter } = useTablePreferences({
    tableId, defaultColumns: defaultColumnKeys, defaultVisible: defaultVisibleKeys, defaultSortKey, defaultSortDirection,
  });
  useEffect(() => { if (latestSortKey && latestSortOnMount) setSort(latestSortKey, 'desc'); }, [latestSortKey, latestSortOnMount, setSort]);

  // Per-screen grid state preserved for the session (workspace tabs).
  const scope = `grid:${tableId}:${typeof window !== "undefined" ? window.location.pathname : ""}`;
  const [savedSearch, setSavedSearch] = useSessionState(`${scope}:q`, "");
  const search = searchValue ?? savedSearch;
  const setSearch = onSearchChange ?? setSavedSearch;
  const [page, setPage] = useSessionState(`${scope}:page`, 0);
  const [pageSize, setPageSize] = useSessionState(`${scope}:size`, defaultPageSize);
  const [dense, setDense] = useSessionState(`grid:${tableId}:comfort-dense`, false);
  const [widths, setWidths] = useSessionState<Record<string, number>>(`grid:${tableId}:widths`, {});
  const [selection, setSelection] = useTransientSelection<string[]>(`${scope}:selection`, []);
  const selectedIds = controlledIds ?? new Set(selection);
  const onSelectionChange = controlledSelection ?? ((ids: Set<string>) => setSelection([...ids]));
  const scrollRef = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setAvailableWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    try { const pos = JSON.parse(sessionStorage.getItem(`${scope}:scroll`) ?? "[0,0]"); el.scrollTop = pos[0]; el.scrollLeft = pos[1]; } catch { /* unavailable storage */ }
  }, [scope, data.length]);
  const [fullscreen, setFullscreen] = useState(false);
  const viewportRef = useViewportGrid(fillViewport);
  const [showFilters, setShowFilters] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const fullOrder = useMemo(() => { const keys = columns.map(c => String(c.key)); return [...preferences.columnOrder.filter(k => keys.includes(k)), ...keys.filter(k => !preferences.columnOrder.includes(k))]; }, [columns, preferences.columnOrder]);
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = fullOrder.indexOf(String(active.id));
      const newIndex = fullOrder.indexOf(String(over.id));
      setColumnOrder(arrayMove(fullOrder, oldIndex, newIndex));
    }
  };

  const visibleColumns = useMemo(() => {
    const ordered = preferences.columnOrder
      .filter(key => preferences.visibleColumns.includes(key))
      .map(key => columns.find(col => String(col.key) === key))
      .filter((col): col is EnhancedColumn<T> => col !== undefined);
    // Columns added after preferences were saved still show.
    const missing = columns.filter(c => !preferences.columnOrder.includes(String(c.key)));
    const all = [...ordered, ...missing];
    return [...all.filter(c => c.frozen), ...all.filter(c => !c.frozen)];
  }, [columns, preferences.columnOrder, preferences.visibleColumns]);

  const columnConfigs: ColumnConfig[] = useMemo(() => columns.map(col => ({
    key: String(col.key), header: col.header, sortable: col.sortable, filterable: col.filterable,
  })), [columns]);

  const processedData = useMemo(() => {
    let result = [...data];
    const q = search.trim().toLowerCase();
    if (q && localSearch) {
      const terms = q.split(/\s+/);
      result = result.filter(item => {
        const hay = columns.map(c => cellText(item, c)).join(" ").toLowerCase();
        return terms.every(t => hay.includes(t));
      });
    }
    Object.entries(preferences.columnFilters).forEach(([key, filterValue]) => {
      if (!filterValue) return;
      const column = columns.find(col => String(col.key) === key);
      if (!column) return;
      result = result.filter(item => cellText(item, column).toLowerCase().includes(filterValue.toLowerCase()));
    });
    if (preferences.sortKey && !keepOrder) {
      const column = columns.find(col => String(col.key) === preferences.sortKey);
      result.sort((a, b) => {
        if (pinFirst) {
          const pa = pinFirst(a), pb = pinFirst(b);
          if (pa !== pb) return pa ? -1 : 1;
        }
        const aValue = column?.getValue ? column.getValue(a) : (a as Record<string, unknown>)[preferences.sortKey as string];
        const bValue = column?.getValue ? column.getValue(b) : (b as Record<string, unknown>)[preferences.sortKey as string];
        if (aValue == null && bValue == null) return 0;
        if (aValue == null) return 1;
        if (bValue == null) return -1;
        const comparison = typeof aValue === "number" && typeof bValue === "number" ? aValue - bValue : String(aValue).localeCompare(String(bValue), undefined, { numeric: true });
        return preferences.sortDirection === 'asc' ? comparison : -comparison;
      });
    }
    return result;
  }, [data, localSearch, search, preferences.columnFilters, preferences.sortKey, preferences.sortDirection, columns, pinFirst, keepOrder]);

  const total = processedData.length;
  const effectiveSize = pageSize > 0 ? pageSize : Math.max(total, 1);
  const pageCount = Math.max(1, Math.ceil(total / effectiveSize));
  const safePage = Math.min(page, pageCount - 1);
  useEffect(() => { if (safePage !== page) setPage(safePage); }, [safePage, page, setPage]);
  const pageRows = pageSize > 0 ? processedData.slice(safePage * effectiveSize, (safePage + 1) * effectiveSize) : processedData;

  const selectedRows = useMemo(() => data.filter(i => selectedIds.has(String(i.id))), [data, selectedIds]);
  const allSelected = processedData.length > 0 && processedData.every(item => selectedIds.has(String(item.id)));
  const someSelected = processedData.some(item => selectedIds.has(String(item.id))) && !allSelected;

  const handleSelectAll = (checked: boolean) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedIds);
    processedData.forEach(item => checked ? next.add(String(item.id)) : next.delete(String(item.id)));
    onSelectionChange(next);
  };
  const handleSelectOne = (id: string, checked: boolean) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedIds);
    if (checked) next.add(id); else next.delete(id);
    onSelectionChange(next);
  };
  const clearSelection = () => onSelectionChange?.(new Set());
  const changeActive = async (items:T[], active:boolean) => {
    if (!manager || !onSetActive || busy) return;
    setBusy(true);
    try { await onSetActive(items, active); clearSelection(); } catch { /* existing mutation reports the failure */ } finally { setBusy(false); }
  };
  const openMenu = (item:T, element:HTMLElement, x:number, y:number) => {
    if (!rowMenu && !onEdit && !onSetActive && !onAdd) {
      const trigger = element.querySelector<HTMLElement>('[data-row-actions] button,button[aria-haspopup="menu"]');
      if (trigger) { trigger.click(); return; }
    }
    setMenu({item,x,y});
  };
  const contextRow = (event:React.MouseEvent<HTMLElement>, item:T) => {
    if (event.target instanceof Element && event.target.closest('a[href]')) return;
    event.preventDefault(); event.stopPropagation();
    openMenu(item,event.currentTarget,event.clientX,event.clientY);
  };
  const holdStart = (event:React.PointerEvent<HTMLElement>, item:T) => {
    if (event.pointerType !== 'touch' || (event.target instanceof Element && event.target.closest('button,input,[role="checkbox"],summary'))) return;
    cancelHold(); suppressClick.current = false;
    origin.current = {x:event.clientX,y:event.clientY};
    const element = event.currentTarget;
    hold.current = setTimeout(() => {
      suppressClick.current = true;
      if (manager && selectable) handleSelectOne(String(item.id), true);
      setHighlight(String(item.id)); setTimeout(() => setHighlight(null), 250);
      openMenu(item, element, origin.current.x, origin.current.y);
    }, CARD_HOLD_MS);
  };

  const handleSort = (key: string, direction: 'asc' | 'desc') => setSort(key, direction);

  // The spreadsheet library is fetched on the first export, never with the list.
  const exportRows = async (format: "xlsx" | "csv", selected = false) => {
    const XLSX = await import("xlsx");
    const rows = selected ? selectedRows : processedData;
    const cols = visibleColumns.filter(c => !c.noExport && c.header);
    const sheet = XLSX.utils.json_to_sheet(rows.map(r => Object.fromEntries(cols.map(c => [c.header, cellText(r, c)]))));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "Data");
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `${exportName ?? tableId}-${stamp}.${format}`, { bookType: format });
  };

  const getResponsiveClass = (hideBelow?: 'sm' | 'md' | 'lg' | 'xl') =>
    hideBelow ? { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' }[hideBelow] : '';

  const cellPad = snug ? (dense ? "py-1 px-2.5 h-11" : "py-0.5 px-2.5 h-8") : dense ? "py-1 px-2 h-8" : roomy ? "py-2 px-4 h-14" : "py-2.5 px-3 h-12";
  const hasLead = selectable || !!attention;
  const leadWidth = (selectable ? 32 : 0) + (attention ? 16 : 0);
  const columnWidths = gridColumnWidths(visibleColumns.map(c => ({ ...c, key: String(c.key) })), widths, availableWidth, leadWidth);
  const activeFilters = Object.values(preferences.columnFilters).filter(Boolean).length;
  // Page-scroll grids keep the header in view only while every column fits; a wider table falls back to a sideways scroll box.
  const tableWidth = Math.max(availableWidth, leadWidth + columnWidths.reduce((n, w) => n + w, 0));
  const flow = pageScroll && !fullscreen && !mobile && availableWidth > 0 && tableWidth <= availableWidth + 1;
  const [stickyTop, setStickyTop] = useState(0);
  useEffect(() => {
    if (!pageScroll) return;
    const measure = () => setStickyTop([...document.querySelectorAll<HTMLElement>('[data-page-sticky], header.sticky')].reduce((n, el) => { const r = el.getBoundingClientRect(); return getComputedStyle(el).position === 'sticky' && r.top <= 1 && r.height > 0 ? Math.max(n, r.bottom) : n; }, 0));
    measure(); window.addEventListener('resize', measure); window.addEventListener('scroll', measure, { passive: true });
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure); };
  }, [pageScroll]);
  const [collapsed, setCollapsed] = useSessionState<string[]>(`grid:${tableId}:collapsed`, []);
  type BodyRow = { group: string; items: T[] } | { item: T };
  const bodyRows = useMemo<BodyRow[]>(() => {
    if (!groupBy) return pageRows.map(item => ({ item }));
    const by = new Map<string, T[]>();
    for (const item of pageRows) { const k = groupBy.key(item); by.set(k, [...(by.get(k) ?? []), item]); }
    const rank = (k: string) => { const i = groupBy.order?.indexOf(k) ?? -1; return i < 0 ? 999 : i; };
    return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).flatMap(([group, items]) => [{ group, items } as BodyRow, ...(collapsed.includes(group) ? [] : items.map(item => ({ item } as BodyRow)))]);
  }, [pageRows, groupBy, collapsed]);
  const toggleGroup = (g: string) => setCollapsed(c => c.includes(g) ? c.filter(x => x !== g) : [...c, g]);
  const groupHeader = (g: { group: string; items: T[] }) => { const open = !collapsed.includes(g.group); const ids = g.items.map(i => String(i.id)); const all = ids.every(i => selectedIds.has(i)); return <div className="flex items-center gap-2">
    {selectable && manager && <Checkbox className="h-3.5 w-3.5" aria-label={`Select all ${groupBy?.label?.(g.group) ?? g.group}`} checked={all} onCheckedChange={v => { const next = new Set(selectedIds); ids.forEach(i => v ? next.add(i) : next.delete(i)); onSelectionChange(next); }} />}
    <button type="button" aria-expanded={open} onClick={() => toggleGroup(g.group)} className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide"><ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} />{groupBy?.label?.(g.group) ?? g.group}<span className="font-normal tabular-nums text-muted-foreground">{g.items.length}</span></button>
  </div>; };
  const from = total === 0 ? 0 : safePage * effectiveSize + 1;
  const to = Math.min(total, (safePage + 1) * effectiveSize);

  return (
    <div ref={viewportRef} data-viewport-grid={fillViewport} data-fullscreen={fullscreen} className={cn(
      "flex flex-col bg-card border border-border rounded-md shadow-sm", flow ? "overflow-clip" : "overflow-hidden",
      mobile && "[&_button:not([role=checkbox])]:min-h-11 [&_input]:min-h-11",
      fillViewport && "viewport-grid",
      fullscreen && "fixed inset-0 z-50 rounded-none"
    )}>
      {/* Top bar: quick filter pills, search, filters, columns */}
      <div className={cn("flex flex-wrap items-center gap-2 px-3 border-b border-border bg-card", snug ? "py-1" : "py-2")}>
        {latestSortKey && !keepOrder && <Button variant={preferences.sortKey === latestSortKey && preferences.sortDirection === 'desc' ? 'secondary' : 'outline'} size="sm" onClick={() => { setSort(latestSortKey, 'desc'); setPage(0); }}>Latest</Button>}
        {quickFilters && quickFilters.length > 0 && (
          <div role="tablist" aria-label="Quick filters" className="inline-flex items-center gap-1 rounded-full bg-muted p-0.5">
            {quickFilters.map(f => (
              <button key={f.value} type="button" role="tab" aria-selected={quickFilter === f.value} onClick={() => { onQuickFilterChange?.(f.value); setPage(0); }}
                className={cn("rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap", quickFilter === f.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {f.label}{f.count != null && <span className="ml-1 tabular-nums text-muted-foreground">{f.count}</span>}
              </button>
            ))}
          </div>
        )}
        {searchable && (
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input ref={searchRef} value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder={searchPlaceholder} aria-label="Search grid" className="h-8 pl-8 pr-7 text-sm" />
            {search && <Button variant="ghost" size="icon" type="button" onClick={() => setSearch("")} className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 text-muted-foreground hover:text-foreground" aria-label="Clear search"><X className="h-3.5 w-3.5" /></Button>}
          </div>
        )}
        {!mobile && <Button variant={showFilters || activeFilters > 0 ? "secondary" : "outline"} size="sm" className="h-8 text-xs" aria-pressed={showFilters} onClick={() => setShowFilters(v => !v)}><Filter className="h-3.5 w-3.5 mr-1" />Filters{activeFilters > 0 && ` (${activeFilters})`}</Button>}
        {toolbar}
        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => Object.keys(preferences.columnFilters).forEach(k => setColumnFilter(k, ""))}>
            Clear {activeFilters} filter{activeFilters > 1 ? "s" : ""}
          </Button>
        )}
        <div className="flex-1" />
        {!mobile && <ColumnsPopover columns={columns.filter(c => c.header).map(c => ({ key: String(c.key), header: c.header }))} order={fullOrder} visible={preferences.visibleColumns} visibleCount={visibleColumns.length}
          onToggle={toggleColumnVisibility} onReorder={setColumnOrder} onResetWidths={Object.keys(widths).length ? () => setWidths({}) : undefined} />}
      </div>

      {!mobile && showFilters && filterContent && <div aria-label="Grid filters" className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-border bg-card">{filterContent}</div>}

      {/* Bulk actions bar */}
      {selectable && selectedRows.length > 0 && (
        createPortal(<div className={cn("flex flex-wrap items-center gap-2 px-3 py-1.5 border border-border bg-card text-xs", mobile ? "fixed inset-x-2 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 rounded-lg shadow-lg max-h-[35vh] overflow-auto animate-in slide-in-from-bottom-4 motion-reduce:animate-none [&_button]:min-h-11" : "hidden")} role="region" aria-label="Phone bulk actions">
          <span className="font-semibold">{selectedRows.length} selected</span>
          {manager && onSetActive && selectedRows.every(i=>!canSetActive || canSetActive(i)) && <><Button variant="outline" size="sm" disabled={busy} onClick={()=>void changeActive(selectedRows,false)}>Deactivate</Button><Button variant="outline" size="sm" disabled={busy} onClick={()=>void changeActive(selectedRows,true)}>Activate</Button></>}
          {canEditSelection(manager,selectedRows.length) && onEdit && <Button variant="outline" size="sm" onClick={()=>onEdit(selectedRows[0])}>Edit</Button>}
          {manager && primaryBulkActions?.(selectedRows,clearSelection)}
          {manager && bulkActions && <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline">More actions</Button></DropdownMenuTrigger><DropdownMenuContent className="max-h-[50vh] overflow-auto max-w-[calc(100vw-2rem)]"><div className="flex flex-col gap-2 p-1 [&_button]:justify-start">{bulkActions(selectedRows,clearSelection)}</div></DropdownMenuContent></DropdownMenu>}
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => exportRows("xlsx", true)}><Download className="h-3 w-3 mr-1" />Export selected</Button>
          <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={clearSelection}><X className="h-4 w-4"/></Button>
        </div>,document.body)
      )}
      {!mobile && selectable && selectedRows.length > 0 && <div role="region" aria-label="Bulk actions" className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-border bg-primary/5 text-xs"><span>{selectedRows.length} selected</span>{manager && onSetActive && selectedRows.every(i=>!canSetActive || canSetActive(i)) && <><Button size="sm" variant="outline" disabled={busy} onClick={()=>void changeActive(selectedRows,false)}>Deactivate</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void changeActive(selectedRows,true)}>Activate</Button></>}{canEditSelection(manager,selectedRows.length) && onEdit && <Button size="sm" variant="outline" onClick={()=>onEdit(selectedRows[0])}>Edit</Button>}{manager && bulkActions?.(selectedRows,clearSelection)}<Button size="sm" variant="outline" onClick={()=>exportRows('xlsx',true)}>Export selected</Button><Button size="icon" variant="ghost" aria-label="Clear selection" onClick={clearSelection}><X className="h-4 w-4"/></Button></div>}
      {menu && <DropdownMenu open onOpenChange={open=>{if(!open)setMenu(null);}}><DropdownMenuTrigger asChild><span className="fixed h-px w-px" style={{left:menu.x,top:menu.y}}/></DropdownMenuTrigger><DropdownMenuContent className="max-h-[60vh] overflow-auto min-w-48 bg-card text-foreground shadow-lg" onCloseAutoFocus={e=>e.preventDefault()} onClick={e=>e.stopPropagation()}>
        <DropdownMenuItem onSelect={()=>rowHref ? navigate(rowHref(menu.item)) : onRowClick?.(menu.item)}>Open</DropdownMenuItem>
        {manager && onEdit && <DropdownMenuItem onSelect={()=>onEdit(menu.item)}>Edit</DropdownMenuItem>}
        {manager && onSetActive && (!canSetActive || canSetActive(menu.item)) && <><DropdownMenuItem disabled={busy} onSelect={()=>void changeActive([menu.item],false)}>Deactivate</DropdownMenuItem><DropdownMenuItem disabled={busy} onSelect={()=>void changeActive([menu.item],true)}>Activate</DropdownMenuItem></>}
        {manager && onAdd && <DropdownMenuItem onSelect={onAdd}>Add new {entityName}</DropdownMenuItem>}
        {rowMenu ? <><DropdownMenuSeparator/>{rowMenu(menu.item)}</> : <><DropdownMenuSeparator/>{columns.map(c=>existingMenu(c.render?.(menu.item)))}</>}
      </DropdownMenuContent></DropdownMenu>}

      {mobile ? <div aria-label="Phone card list" className="divide-y min-w-0">
        {bodyRows.map(entry => 'group' in entry ? <div key={`group:${entry.group}`} className="bg-muted/60 px-3 py-1.5">{groupHeader(entry)}</div> : ((item: T) => <article key={String(item.id)} onContextMenu={e=>contextRow(e,item)} onPointerDown={e=>holdStart(e,item)} onPointerMove={e=>{if(cancelCardHold(origin.current,e.clientX,e.clientY))cancelHold();}} onPointerUp={cancelHold} onPointerCancel={cancelHold} onClickCapture={e=>{if(suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=false;}}} className={cn(mobileCard ? "px-3 py-1.5 min-w-0 transition-colors" : "p-3 space-y-3 min-w-0 transition-colors", selectedIds.has(String(item.id)) && 'bg-primary/5', highlight===String(item.id) && 'bg-accent')}>
          {mobileCard ? <div className="flex gap-3 items-center min-w-0">{selectable && <Checkbox className="h-5 w-5 shrink-0" aria-label="Select row" checked={selectedIds.has(String(item.id))} onCheckedChange={v=>handleSelectOne(String(item.id),!!v)}/>}<div className="min-w-0 flex-1">{mobileCard(item)}</div></div> : <>
          <div className="flex gap-3 items-start">{selectable && <Checkbox className="mt-1 h-5 w-5" aria-label="Select row" checked={selectedIds.has(String(item.id))} onCheckedChange={v=>handleSelectOne(String(item.id),!!v)}/>}<div className="min-w-0 flex-1">{visibleColumns.slice(0,1).map(c=><div key={String(c.key)} className="font-semibold break-words">{rowHref?<Link to={rowHref(item)}>{c.render?c.render(item):cellText(item,c)}</Link>:onRowClick?<Button variant="ghost" className="p-0 min-h-11 h-auto text-left whitespace-normal justify-start" onClick={()=>onRowClick(item)}>{c.render?c.render(item):cellText(item,c)}</Button>:c.render?c.render(item):cellText(item,c)}</div>)}{attention?.(item)&&<p className="text-xs text-warning">{attention(item)}</p>}</div></div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 min-w-0">{visibleColumns.slice(1,5).filter(c=>!c.noExport).map(c=><div key={String(c.key)} className="min-w-0"><dt className="text-xs text-muted-foreground">{c.header}</dt><dd className="text-sm break-words [&_*]:max-w-full">{c.render?c.render(item):cellText(item,c)||'—'}</dd></div>)}</dl>
          {visibleColumns.length>5&&<details><summary className="min-h-11 flex items-center text-sm text-primary cursor-pointer">More details</summary><dl className="space-y-2">{visibleColumns.slice(5).filter(c=>!c.noExport).map(c=><div key={String(c.key)} className="min-w-0"><dt className="text-xs text-muted-foreground">{c.header}</dt><dd className="text-sm break-words [&_*]:max-w-full">{c.render?c.render(item):cellText(item,c)||'—'}</dd></div>)}</dl></details>}
          <div className="flex flex-wrap gap-2 [&_button]:min-h-11 [&_button]:min-w-11">{visibleColumns.filter(c=>c.noExport).map(c=><div className="min-w-0 max-w-full" key={String(c.key)}>{c.render?.(item)}</div>)}</div>
          </>}
        </article>)(entry.item))}
        {!pageRows.length&&<p className="p-6 text-sm text-muted-foreground">{emptyText}</p>}
      </div> : <div data-grid-scroll ref={scrollRef} onScroll={e => { try { sessionStorage.setItem(`${scope}:scroll`, JSON.stringify([e.currentTarget.scrollTop, e.currentTarget.scrollLeft])); } catch { /* unavailable storage */ } }} className={cn(flow ? "overflow-visible" : "overflow-auto", "min-h-0", fullscreen && "flex-1")} style={fullscreen ? undefined : { maxHeight: pageScroll ? "none" : maxHeight }}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <table style={{ width: tableWidth }} className={cn("table-fixed caption-bottom border-separate border-spacing-0", dense ? "text-xs" : "text-sm")}>
            <thead className="sticky z-20" style={{ top: flow ? stickyTop : 0 }}>
              <tr className="bg-table-header">
                {hasLead && (
                  <th className={cn("sticky left-0 z-30 bg-table-header border-b border-table-border text-left", cellPad)} style={{ width: leadWidth, minWidth: leadWidth }}>
                    <div className="flex items-center gap-1">
                      {selectable && <IndeterminateCheckbox checked={allSelected} indeterminate={someSelected} onCheckedChange={handleSelectAll} aria-label="Select all" className="h-3.5 w-3.5" />}
                    </div>
                  </th>
                )}
                <SortableContext items={visibleColumns.map(col => String(col.key))} strategy={horizontalListSortingStrategy}>
                  {visibleColumns.map((column, ci) => {
                    const key = String(column.key);
                    const isSorted = preferences.sortKey === key;
                    const SortIcon = isSorted ? (preferences.sortDirection === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                    const filterVal = preferences.columnFilters[key] || "";
                    return (
                      <SortableHeader
                        key={key}
                        id={key}
                        width={columnWidths[ci]}
                        left={ci === 0 ? leadWidth : undefined}
                        onResize={(w) => setWidths(prev => ({ ...prev, [key]: w }))}
                        className={cn(
                          "bg-table-header text-table-header-foreground text-xs font-medium whitespace-nowrap border-b border-table-border",
                          cellPad, column.className, getResponsiveClass(column.hideBelow), column.align === 'right' && "text-right [&>div]:justify-end",
                          ci === 0 && "sticky z-30 border-r border-table-border"
                        )}
                      >
                        <div className="flex flex-col flex-1 min-w-0" style={undefined}>
                          <div className={cn("flex items-center gap-0.5", column.sortable !== false && "cursor-pointer select-none")} onClick={() => column.sortable !== false && setSort(key)}>
                            <span className="truncate" title={column.header}>{column.header}</span>
                            {column.sortable !== false && <SortIcon className={cn("h-3 w-3 shrink-0", isSorted ? "text-primary" : "text-table-header-foreground/40")} />}
                            {filterVal && <Filter className="h-3 w-3 text-primary shrink-0" />}
                          </div>
                          {showFilters && column.filterable !== false && (
                            <Input value={filterVal} onChange={e => { setColumnFilter(key, e.target.value); setPage(0); }} onClick={e => e.stopPropagation()} placeholder="Filter" aria-label={`Filter ${column.header}`} className="h-6 mt-1 px-1.5 text-[11px] font-normal" />
                          )}
                        </div>
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 data-[state=open]:opacity-100 bg-table-header rounded">
                        <ColumnHeaderMenu
                          column={{ key, header: column.header, sortable: column.sortable, filterable: column.filterable }}
                          allColumns={columnConfigs}
                          visibleColumns={preferences.visibleColumns}
                          sortKey={preferences.sortKey}
                          sortDirection={preferences.sortDirection}
                          columnFilter={filterVal}
                          onSort={handleSort}
                          onToggleColumn={toggleColumnVisibility}
                          onFilterChange={setColumnFilter}
                        />
                        </span>
                      </SortableHeader>
                    );
                  })}
                </SortableContext>
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((entry, index) => {
                if ('group' in entry) return <tr key={`group:${entry.group}`} className="bg-muted/60"><td colSpan={visibleColumns.length + (hasLead ? 1 : 0)} className="border-b border-table-border px-2.5 py-1">{groupHeader(entry)}</td></tr>;
                const item = entry.item;
                const id = String(item.id);
                const isSelected = selectedIds.has(id);
                const warn = attention?.(item);
                const rowBg = isSelected ? "bg-secondary" : index % 2 === 1 ? "bg-table-stripe" : "bg-card";
                return (
                  <tr
                    key={id}
                    onContextMenu={e=>contextRow(e,item)}
                    onClick={rowHref ? undefined : e => { if (e.target instanceof Element && e.target.closest('a,button,input,[role="button"],[role="switch"],[role="checkbox"]')) return; if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) onRowClick?.(item); }}
                    className={cn("group/row", rowBg, (onRowClick || rowHref) && "cursor-pointer")}
                  >
                    {hasLead && (
                      <td className={cn("sticky left-0 z-10 border-b border-table-border group-hover/row:bg-muted", rowBg, cellPad)}>
                        <div className="flex items-center gap-1">
                          {selectable && <Checkbox checked={isSelected} onCheckedChange={(c) => handleSelectOne(id, !!c)} onClick={(e) => e.stopPropagation()} aria-label="Select row" className="h-3.5 w-3.5" />}
                          {attention && (warn ? <span className="h-2 w-2 rounded-full bg-warning shrink-0" title={warn} aria-label={warn} /> : <span className="h-2 w-2 shrink-0" />)}
                        </div>
                      </td>
                    )}
                    {visibleColumns.map((column, ci) => {
                      const w = columnWidths[ci];
                      return (
                        <td
                          key={String(column.key)}
                          style={{ width: w, minWidth: w, maxWidth: w, ...(ci === 0 ? { left: hasLead ? leadWidth : 0 } : {}) }}
                          className={cn(
                            "text-foreground border-b border-table-border group-hover/row:bg-muted align-middle",
                            cellPad, column.className, getResponsiveClass(column.hideBelow), column.align === 'right' && "text-right tabular-nums",
                            ci === 0 && cn("sticky z-10 font-medium border-r", rowBg)
                          )}
                        >
                          <div className={column.wrap ? "whitespace-normal break-words" : "truncate"} title={column.wrap ? undefined : cellText(item, column) || undefined}>
                            {rowHref && ci === 0
                              ? <Link to={rowHref(item)} className="hover:text-primary hover:underline">{column.render ? column.render(item) : cellText(item, column)}</Link>
                              : column.render ? column.render(item) : cellText(item, column)}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {pageRows.length === 0 && (
                <tr><td colSpan={visibleColumns.length + (hasLead ? 1 : 0)} className="h-24 text-center text-muted-foreground">{emptyText}</td></tr>
              )}
            </tbody>
          </table>
        </DndContext>
      </div>}

      {/* Footer bar */}
      <div data-grid-footer className="shrink-0 flex flex-wrap items-center gap-1 px-2 py-1 border-t border-border bg-muted/30 text-xs text-muted-foreground">
        <span className="font-medium text-foreground mr-2">{total.toLocaleString()} row{total === 1 ? "" : "s"}</span>
        {searchable && <Button variant="ghost" size="icon" className="h-7 w-7" title="Quick search" aria-label="Quick search" onClick={() => searchRef.current?.focus()}><Search className="h-3.5 w-3.5" /></Button>}
        <Button variant={showFilters ? "secondary" : "ghost"} size="icon" className="h-7 w-7" title="Column filters" aria-label="Column filters" onClick={() => setShowFilters(v => !v)}><Filter className="h-3.5 w-3.5" /></Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" title={snug ? (dense ? "Compact rows" : "Taller rows") : dense ? "Comfortable rows" : "Dense rows"} aria-label="Toggle density" onClick={() => setDense(!dense)}>{dense ? <Rows3 className="h-3.5 w-3.5" /> : <Rows4 className="h-3.5 w-3.5" />}</Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" title={fullscreen ? "Exit fullscreen" : "Fullscreen"} aria-label="Toggle fullscreen" onClick={() => setFullscreen(v => !v)}>{fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7" title="Columns" aria-label="Column settings"><Settings2 className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 overflow-auto">
            <DropdownMenuLabel className="text-xs">Columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {columns.filter(c => c.header).map(c => (
              <DropdownMenuCheckboxItem key={String(c.key)} checked={preferences.visibleColumns.includes(String(c.key))} disabled={visibleColumns.length === 1 && preferences.visibleColumns.includes(String(c.key))} onCheckedChange={() => toggleColumnVisibility(String(c.key))} onSelect={e => e.preventDefault()} className="text-xs">{c.header}</DropdownMenuCheckboxItem>
            ))}
            {Object.keys(widths).length > 0 && (<><DropdownMenuSeparator /><DropdownMenuItem className="text-xs" onSelect={() => setWidths({})}>Reset widths</DropdownMenuItem></>)}
          </DropdownMenuContent>
        </DropdownMenu>
        {(
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7" title="Export" aria-label="Export"><Download className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel className="text-xs">{`Export ${total} filtered rows`}</DropdownMenuLabel>
              <DropdownMenuItem className="text-xs" onSelect={() => exportRows("xlsx")}>Excel (.xlsx)</DropdownMenuItem>
              <DropdownMenuItem className="text-xs" onSelect={() => exportRows("csv")}>CSV (.csv)</DropdownMenuItem>
              {selectedRows.length > 0 && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => exportRows("xlsx", true)}>Selected Excel (.xlsx)</DropdownMenuItem><DropdownMenuItem onSelect={() => exportRows("csv", true)}>Selected CSV (.csv)</DropdownMenuItem></>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="flex-1" />
        {defaultPageSize > 0 && (
          <>
            <span className="hidden sm:inline">Rows</span>
            <Select value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(0); }}>
              <SelectTrigger className="h-7 w-[72px] text-xs" aria-label="Page size"><SelectValue /></SelectTrigger>
              <SelectContent>{[25, 50, 100, 250, 500].map(n => <SelectItem key={n} value={String(n)} className="text-xs">{n}</SelectItem>)}</SelectContent>
            </Select>
            <span className="tabular-nums px-1" aria-live="polite">{from}–{to} of {total.toLocaleString()}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></Button>
          </>
        )}
      </div>
    </div>
  );
}
