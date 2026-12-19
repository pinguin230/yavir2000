import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpDown,
  Check,
  Download,
  MapPin,
  MessageSquare,
  Navigation,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AuthorizedUserDto,
  CreatePointInput,
  ServicePointDto,
  ListItemDto,
} from '../../shared/schemas.js';
import { StatusBadges, StatusChips } from './StatusChips.js';
import { CategoryFilter, matchesCategory, type CategoryFilterValue } from './CategoryFilter.js';
import {
  DEFAULT_UKRAINE_REGION,
  UKRAINE_REGIONS,
  UKRAINE_REGION_CENTERS,
} from '../../shared/ukraine.js';
import {
  formatDateTimeUk,
  formatDateUk,
  formatServiceMonth,
  getCurrentYearMonth,
  getPointStateForMonth,
  type PointMonthState,
  matchesStatus,
  customStatusNames,
  type StatusFilter,
} from '../lib/months.js';
import { searchUkraineAddress } from '../lib/geocode.js';

type SortField = 'title' | 'region' | 'assignee' | 'status' | 'updatedAt';
type SortDir = 'asc' | 'desc';

interface PointsTablePageProps {
  categories: ListItemDto[];
  categoryFilter: CategoryFilterValue;
  onCategoryFilterChange: (value: CategoryFilterValue) => void;
  points: ServicePointDto[];
  colleagues: AuthorizedUserDto[];
  currentUserEmail: string | null;
  selectedMonth: string | 'all';
  selectedRegion: string;
  assigneeFilter: string;
  statusFilter: StatusFilter;
  statuses: ListItemDto[];
  searchQuery: string;
  selectedPointId: string | null;
  routeOrderByPointId: Map<string, number>;
  onSearchChange: (q: string) => void;
  onRegionChange: (region: string) => void;
  onAssigneeFilterChange: (val: string) => void;
  onStatusFilterChange: (val: StatusFilter) => void;
  onOpenCreateModal: () => void;
  onQuickCreatePoint: (input: CreatePointInput) => Promise<void>;
  onOpenPointDrawer: (pointId: string) => void;
  onJumpToMapPoint: (pointId: string) => void;
  onEditPoint: (point: ServicePointDto) => void;
  onDeletePoints: (pointIds: string[]) => Promise<void>;
  onAssignColleagueBulk: (
    pointIds: string[],
    email: string | null,
    displayName: string | null,
  ) => Promise<void>;
  onQuickCompleteBulk: (pointIds: string[]) => Promise<void>;
  onToggleSingleComplete: (point: ServicePointDto) => Promise<void>;
  onToggleInRoute: (point: ServicePointDto) => void;
  onBuildRouteFromPoints: (points: ServicePointDto[]) => void;
}

const STATUS_WEIGHT: Record<PointMonthState, number> = {
  planned: 1,
  none: 2,
  completed: 3,
};

export function PointsTablePage({
  categories,
  categoryFilter,
  onCategoryFilterChange,
  points,
  colleagues,
  currentUserEmail,
  selectedMonth,
  selectedRegion,
  assigneeFilter,
  statusFilter,
  statuses,
  searchQuery,
  selectedPointId,
  routeOrderByPointId,
  onSearchChange,
  onRegionChange,
  onAssigneeFilterChange,
  onStatusFilterChange,
  onOpenCreateModal,
  onQuickCreatePoint,
  onOpenPointDrawer,
  onJumpToMapPoint,
  onEditPoint,
  onDeletePoints,
  onAssignColleagueBulk,
  onQuickCompleteBulk,
  onToggleSingleComplete,
  onToggleInRoute,
  onBuildRouteFromPoints,
}: PointsTablePageProps) {
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  // Inline Quick-Add Row State
  const [showQuickRow, setShowQuickRow] = useState(false);
  const [qTitle, setQTitle] = useState('');
  const [qRegion, setQRegion] = useState(
    selectedRegion !== 'all' ? selectedRegion : DEFAULT_UKRAINE_REGION,
  );
  const [qAddress, setQAddress] = useState('');
  const [qAssignee, setQAssignee] = useState(currentUserEmail ?? '');
  const [qDesc, setQDesc] = useState('');
  const [qSaving, setQSaving] = useState(false);

  const activeYm = selectedMonth === 'all' ? getCurrentYearMonth() : selectedMonth;
  const periodLabel =
    selectedMonth === 'all' ? 'Усі періоди' : formatServiceMonth(selectedMonth);

  // Global stats across all points for KPI cards
  const kpi = useMemo(() => {
    let completed = 0;
    let planned = 0;
    let none = 0;
    let unassigned = 0;
    for (const p of points) {
      const st = getPointStateForMonth(p, selectedMonth);
      if (st === 'completed') completed++;
      else if (st === 'planned') planned++;
      else none++;
      if (!p.assignedToEmail) unassigned++;
    }
    const pct = points.length > 0 ? Math.round((completed / points.length) * 100) : 0;
    return { total: points.length, completed, planned, none, unassigned, pct };
  }, [points, selectedMonth]);

  const regionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of points) {
      map.set(p.region, (map.get(p.region) ?? 0) + 1);
    }
    return map;
  }, [points]);

  // Filter & Sort rows
  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = points.filter((p) => {
      if (!matchesCategory(p, categoryFilter)) return false;
      if (selectedRegion !== 'all' && p.region !== selectedRegion) return false;
      if (assigneeFilter === 'mine') {
        if (!currentUserEmail || p.assignedToEmail !== currentUserEmail) return false;
      } else if (assigneeFilter === 'unassigned') {
        if (p.assignedToEmail) return false;
      } else if (assigneeFilter !== 'all') {
        if (p.assignedToEmail !== assigneeFilter) return false;
      }
      if (!matchesStatus(p, selectedMonth, statusFilter)) return false;
      if (q) {
        const hay =
          `${p.title} ${p.region} ${p.address} ${p.description} ${p.assignedToName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title, 'uk');
      } else if (sortField === 'region') {
        cmp =
          a.region.localeCompare(b.region, 'uk') ||
          a.address.localeCompare(b.address, 'uk');
      } else if (sortField === 'assignee') {
        cmp = (a.assignedToName ?? 'яяя').localeCompare(
          b.assignedToName ?? 'яяя',
          'uk',
        );
      } else if (sortField === 'status') {
        cmp =
          STATUS_WEIGHT[getPointStateForMonth(a, selectedMonth)] -
          STATUS_WEIGHT[getPointStateForMonth(b, selectedMonth)];
      } else {
        cmp = a.updatedAt.localeCompare(b.updatedAt);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    categoryFilter,
    points,
    selectedRegion,
    assigneeFilter,
    currentUserEmail,
    statusFilter,
    selectedMonth,
    searchQuery,
    sortField,
    sortDir,
  ]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'updatedAt' ? 'desc' : 'asc');
    }
  }

  const allVisibleChecked =
    visibleRows.length > 0 && visibleRows.every((r) => checkedIds.has(r.id));

  function toggleCheckAll() {
    if (allVisibleChecked) {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const r of visibleRows) next.delete(r.id);
        return next;
      });
    } else {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const r of visibleRows) next.add(r.id);
        return next;
      });
    }
  }

  function toggleCheckOne(id: string) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const selectedPointsList = useMemo(
    () => points.filter((p) => checkedIds.has(p.id)),
    [points, checkedIds],
  );

  async function handleQuickRowSubmit(e: FormEvent) {
    e.preventDefault();
    if (qTitle.trim().length < 2) return;
    setQSaving(true);

    try {
      const center =
        UKRAINE_REGION_CENTERS.find((r) => r.name === qRegion) ??
        UKRAINE_REGION_CENTERS[0]!;
      let lat = center.lat;
      let lng = center.lng;
      let finalRegion = qRegion;

      if (qAddress.trim().length >= 3) {
        try {
          const found = await searchUkraineAddress(
            `${qAddress.trim()}, ${qRegion === 'м. Київ' ? 'Київ' : qRegion}`,
          );
          if (found[0]) {
            lat = found[0].lat;
            lng = found[0].lng;
            finalRegion = found[0].region;
          }
        } catch {
          // keep region center fallback
        }
      }

      const colleague = colleagues.find((c) => c.email === qAssignee);
      await onQuickCreatePoint({
        title: qTitle.trim(),
        region: finalRegion,
        address: qAddress.trim(),
        latitude: lat,
        longitude: lng,
        description: qDesc.trim(),
        assignedToEmail: qAssignee ? qAssignee : null,
        assignedToName: colleague ? colleague.displayName : qAssignee || null,
      });

      setQTitle('');
      setQAddress('');
      setQDesc('');
      setShowQuickRow(false);
    } finally {
      setQSaving(false);
    }
  }

  function exportCsv() {
    const header = [
      'Назва об’єкта',
      'Область',
      'Категорія',
      'Адреса',
      'Відповідальний інженер',
      `Статус ТО (${periodLabel})`,
      'Хто виконав ТО',
      'Дата виконання',
      'Обладнання',
      'Координати',
    ];

    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

    const lines = visibleRows.map((p) => {
      const st = getPointStateForMonth(p, selectedMonth);
      const monthEvents =
        selectedMonth === 'all'
          ? p.events
          : p.events.filter((e) => e.serviceMonth === selectedMonth);
      const doneEvt = monthEvents.find((e) => e.status === 'completed');
      const plannedEvt = monthEvents.find((e) => e.status === 'planned');

      const statusLabel =
        st === 'completed'
          ? 'Виконано'
          : st === 'planned'
            ? `Заплановано (${formatDateUk(plannedEvt?.scheduledDate)})`
            : 'Без ТО';

      return [
        p.title,
        p.region,
        categories
          .filter((c) => p.categoryIds.includes(c.id))
          .map((c) => c.name)
          .join(', '),
        p.address,
        p.assignedToName ?? 'Не закріплено',
        [statusLabel, ...customStatusNames(p, selectedMonth, statuses)].join(', '),
        doneEvt?.performedByName ?? doneEvt?.performedByEmail ?? '—',
        doneEvt?.completedAt ? formatDateTimeUk(doneEvt.completedAt) : '—',
        p.description,
        `${p.latitude}, ${p.longitude}`,
      ]
        .map(escapeCsv)
        .join(';');
    });

    const csvContent = '\uFEFF' + [header.map(escapeCsv).join(';'), ...lines].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `yavir2000-objects-${activeYm}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#f6f6f4]">
      <div className="max-w-[1480px] mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* Top Heading + Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111111]">
              Реєстр об’єктів охорони — {periodLabel}
            </h1>
            <p className="text-xs text-[#666666] mt-0.5">
              Табличне керування точками, розподіл відповідальних інженерів та контроль виконання ТО без карти
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#f0f0ed] border border-[#dcdcd6] px-3.5 py-2 text-xs font-medium text-[#111111] transition cursor-pointer touch-manipulation"
            >
              <Download className="w-3.5 h-3.5 text-[#5e5f5c]" />
              <span>Експорт CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQuickRow((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition cursor-pointer touch-manipulation ${
                showQuickRow
                  ? 'bg-[#131515] text-white border-[#131515]'
                  : 'bg-white hover:bg-[#f0f0ed] text-[#111111] border-[#dcdcd6]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Швидкий рядок</span>
            </button>

            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111] px-4 py-2 text-xs font-semibold transition cursor-pointer touch-manipulation"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Додати об’єкт</span>
            </button>
          </div>
        </div>

        {/* Clickable KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onStatusFilterChange('all');
              onAssigneeFilterChange('all');
            }}
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              statusFilter === 'all' && assigneeFilter === 'all'
                ? 'bg-white border-[#111111] shadow-xs'
                : 'bg-white border-[#e3e3df] hover:border-[#b8b8b2]'
            }`}
          >
            <div className="text-[11px] text-[#666666]">Усього об’єктів</div>
            <div className="text-xl font-bold text-[#111111] font-mono-num mt-0.5">
              {kpi.total}
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onStatusFilterChange(statusFilter === 'completed' ? 'all' : 'completed')
            }
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              statusFilter === 'completed'
                ? 'bg-[#ecfdf3] border-[#15803d]'
                : 'bg-white border-[#e3e3df] hover:border-[#b8b8b2]'
            }`}
          >
            <div className="text-[11px] text-[#15803d] font-medium">
              ТО виконано ({kpi.pct}%)
            </div>
            <div className="text-xl font-bold text-[#15803d] font-mono-num mt-0.5">
              {kpi.completed}
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onStatusFilterChange(statusFilter === 'planned' ? 'all' : 'planned')
            }
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              statusFilter === 'planned'
                ? 'bg-[#fef7d6] border-[#111111]'
                : 'bg-white border-[#e3e3df] hover:border-[#b8b8b2]'
            }`}
          >
            <div className="text-[11px] text-[#7a6000] font-medium">У плані ТО</div>
            <div className="text-xl font-bold text-[#111111] font-mono-num mt-0.5">
              {kpi.planned}
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onStatusFilterChange(statusFilter === 'none' ? 'all' : 'none')
            }
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              statusFilter === 'none'
                ? 'bg-[#f0f0ed] border-[#111111]'
                : 'bg-white border-[#e3e3df] hover:border-[#b8b8b2]'
            }`}
          >
            <div className="text-[11px] text-[#666666]">Без запису ТО</div>
            <div className="text-xl font-bold text-[#111111] font-mono-num mt-0.5">
              {kpi.none}
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onAssigneeFilterChange(
                assigneeFilter === 'unassigned' ? 'all' : 'unassigned',
              )
            }
            className={`col-span-2 sm:col-span-1 text-left rounded-2xl border p-3 transition cursor-pointer ${
              assigneeFilter === 'unassigned'
                ? 'bg-[#fef3f2] border-[#b42318]'
                : 'bg-white border-[#e3e3df] hover:border-[#b8b8b2]'
            }`}
          >
            <div className="text-[11px] text-[#666666]">Не закріплені</div>
            <div className="text-xl font-bold text-[#111111] font-mono-num mt-0.5">
              {kpi.unassigned}
            </div>
          </button>
        </div>

        {/* Inline Quick-Add Form Card */}
        {showQuickRow && (
          <form
            onSubmit={handleQuickRowSubmit}
            className="rounded-2xl border border-[#111111] bg-white p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111111]">
                Швидке додавання об’єкта в таблицю (координати визначаться автоматично за адресою)
              </span>
              <button
                type="button"
                onClick={() => setShowQuickRow(false)}
                className="text-[#767773] hover:text-[#111111] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                minLength={2}
                autoFocus
                value={qTitle}
                onChange={(e) => setQTitle(e.target.value)}
                placeholder="Назва об’єкта / № пульту *"
                className="sm:col-span-3 rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3 py-2 text-sm sm:text-xs text-[#111111] focus:outline-none"
              />
              <select
                value={qRegion}
                onChange={(e) => setQRegion(e.target.value)}
                className="sm:col-span-2 rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-2.5 py-2 text-sm sm:text-xs font-medium text-[#111111] focus:outline-none"
              >
                {UKRAINE_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={qAddress}
                onChange={(e) => setQAddress(e.target.value)}
                placeholder="Місто, вулиця, будинок"
                className="sm:col-span-3 rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3 py-2 text-sm sm:text-xs text-[#111111] focus:outline-none"
              />
              <select
                value={qAssignee}
                onChange={(e) => setQAssignee(e.target.value)}
                className="sm:col-span-2 rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-2.5 py-2 text-sm sm:text-xs font-medium text-[#111111] focus:outline-none"
              >
                <option value="">Не закріплено</option>
                {colleagues.map((c) => (
                  <option key={c.id} value={c.email}>
                    {c.displayName.split('—')[0]?.trim()}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-2 flex gap-2">
                <input
                  type="text"
                  value={qDesc}
                  onChange={(e) => setQDesc(e.target.value)}
                  placeholder="ППК / прим."
                  className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-2.5 py-2 text-sm sm:text-xs text-[#111111] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={qSaving}
                  className="shrink-0 rounded-xl bg-[#fdd746] hover:bg-[#f4ca25] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-[#111111] cursor-pointer"
                >
                  {qSaving ? '...' : 'Додати'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter Bar + Bulk Actions Bar */}
        <div className="rounded-2xl border border-[#e3e3df] bg-white p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <div className="sm:col-span-5 relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#8a8b87] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Фільтр за назвою, адресою, системою, відповідальним..."
                className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] pl-8 pr-8 py-2 text-sm sm:text-xs text-[#111111] placeholder:text-[#8a8b87] focus:outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2.5 text-[#8a8b87] hover:text-[#111111] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="sm:col-span-3">
              <select
                value={selectedRegion}
                onChange={(e) => onRegionChange(e.target.value)}
                className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] px-3 py-2 text-xs font-medium text-[#111111] focus:outline-none cursor-pointer"
              >
                <option value="all">Усі області ({points.length})</option>
                {UKRAINE_REGIONS.map((reg) => {
                  const cnt = regionCounts.get(reg) ?? 0;
                  return (
                    <option key={reg} value={reg}>
                      {reg} {cnt > 0 ? `(${cnt})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="sm:col-span-4">
              <select
                value={assigneeFilter}
                onChange={(e) => onAssigneeFilterChange(e.target.value)}
                className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] px-3 py-2 text-xs font-medium text-[#111111] focus:outline-none cursor-pointer"
              >
                <option value="all">Усі відповідальні інженери</option>
                <option value="mine">Закріплені за мною</option>
                <option value="unassigned">Не закріплені ({kpi.unassigned})</option>
                {colleagues.map((c) => (
                  <option key={c.id} value={c.email}>
                    {c.displayName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <CategoryFilter
            categories={categories}
            value={categoryFilter}
            onChange={onCategoryFilterChange}
          />
          <StatusChips
            statuses={statuses}
            points={points}
            month={selectedMonth}
            value={statusFilter}
            onChange={onStatusFilterChange}
          />

          {/* Bulk Operations Strip when 1+ rows selected */}
          {selectedPointsList.length > 0 && (
            <div className="rounded-xl bg-[#131515] text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center justify-center rounded-full bg-[#fdd746] text-[#111111] font-bold font-mono-num px-2 py-0.5 text-[11px]">
                  {selectedPointsList.length}
                </span>
                <span>об’єктів вибрано</span>
                <button
                  type="button"
                  onClick={() => setCheckedIds(new Set())}
                  className="text-[11px] text-[#a6a7a3] hover:text-white underline ml-1 cursor-pointer"
                >
                  Скинути
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Bulk Assign Colleague */}
                <select
                  disabled={bulkBusy}
                  defaultValue=""
                  onChange={async (e) => {
                    const val = e.target.value;
                    if (!val) return;
                    e.target.value = '';
                    setBulkBusy(true);
                    try {
                      if (val === '__clear__') {
                        await onAssignColleagueBulk(
                          selectedPointsList.map((p) => p.id),
                          null,
                          null,
                        );
                      } else {
                        const found = colleagues.find((c) => c.email === val);
                        await onAssignColleagueBulk(
                          selectedPointsList.map((p) => p.id),
                          val,
                          found?.displayName ?? val,
                        );
                      }
                    } finally {
                      setBulkBusy(false);
                    }
                  }}
                  className="rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium px-3 py-1.5 focus:outline-none cursor-pointer"
                >
                  <option value="" className="text-black">
                    Призначити колегу...
                  </option>
                  <option value="__clear__" className="text-black">
                    — Зняти відповідального —
                  </option>
                  {colleagues.map((c) => (
                    <option key={c.id} value={c.email} className="text-black">
                      {c.displayName.split('—')[0]?.trim()}
                    </option>
                  ))}
                </select>

                {/* Bulk Complete ТО */}
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={async () => {
                    setBulkBusy(true);
                    try {
                      await onQuickCompleteBulk(selectedPointsList.map((p) => p.id));
                      setCheckedIds(new Set());
                    } finally {
                      setBulkBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111] px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  ТО виконано
                </button>

                {/* Build Optimal Route on Map from Checked Rows */}
                {selectedPointsList.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => onBuildRouteFromPoints(selectedPointsList)}
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-xs font-medium transition cursor-pointer"
                  >
                    <Navigation className="w-3 h-3 text-[#fdd746]" />
                    Прокласти маршрут
                  </button>
                )}

                {/* Bulk Delete */}
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `Видалити вибрані об’єкти (${selectedPointsList.length} шт.)?`,
                      )
                    ) {
                      return;
                    }
                    setBulkBusy(true);
                    try {
                      await onDeletePoints(selectedPointsList.map((p) => p.id));
                      setCheckedIds(new Set());
                    } finally {
                      setBulkBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#b42318] hover:bg-[#912018] text-white px-3 py-1.5 text-xs font-medium transition cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Видалити
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Desktop & Tablet Data Table */}
        <div className="hidden md:block rounded-2xl border border-[#e3e3df] bg-white overflow-hidden shadow-[0_1px_4px_rgba(17,17,17,0.03)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ecece8] bg-[#fafaf8] text-[11px] font-semibold text-[#5e5f5c] uppercase tracking-wider">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleChecked}
                      onChange={toggleCheckAll}
                      className="rounded border-[#cfcfc9] accent-[#131515] w-4 h-4 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('title')}
                      className="inline-flex items-center gap-1 hover:text-[#111111] cursor-pointer"
                    >
                      Об’єкт та система
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('region')}
                      className="inline-flex items-center gap-1 hover:text-[#111111] cursor-pointer"
                    >
                      Область / Адреса
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 w-52">
                    <button
                      type="button"
                      onClick={() => toggleSort('assignee')}
                      className="inline-flex items-center gap-1 hover:text-[#111111] cursor-pointer"
                    >
                      Відповідальний
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 w-64">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-[#111111] cursor-pointer"
                    >
                      ТО ({periodLabel})
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 pl-3 pr-4 text-right w-44">Дії</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#efefe9] text-xs">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#767773]">
                      За обраними фільтрами об’єктів не знайдено.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((p) => {
                    const isChecked = checkedIds.has(p.id);
                    const isDrawerOpen = p.id === selectedPointId;
                    const st = getPointStateForMonth(p, selectedMonth);
                    const routeNum = routeOrderByPointId.get(p.id) ?? null;
                    const monthEvents =
                      selectedMonth === 'all'
                        ? p.events
                        : p.events.filter((e) => e.serviceMonth === selectedMonth);
                    const doneEvt = monthEvents.find((e) => e.status === 'completed');
                    const plannedEvt = monthEvents.find((e) => e.status === 'planned');

                    return (
                      <tr
                        key={p.id}
                        className={`transition ${
                          isDrawerOpen
                            ? 'bg-[#faf9f0]'
                            : isChecked
                              ? 'bg-[#f8f8f3]'
                              : 'hover:bg-[#fafaf8]'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 align-top pt-3.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleCheckOne(p.id)}
                            className="rounded border-[#cfcfc9] accent-[#131515] w-4 h-4 cursor-pointer"
                          />
                        </td>

                        {/* Title & Equipment */}
                        <td className="py-3 px-3 align-top max-w-[300px]">
                          <button
                            type="button"
                            onClick={() => onOpenPointDrawer(p.id)}
                            className="text-left font-semibold text-[13px] text-[#111111] hover:underline leading-snug cursor-pointer"
                          >
                            {p.title}
                          </button>
                          <StatusBadges point={p} month={selectedMonth} statuses={statuses} />
                          {p.description && (
                            <div className="text-[11px] text-[#666666] truncate mt-0.5">
                              {p.description}
                            </div>
                          )}
                        </td>

                        {/* Region, Address & Jump to Map */}
                        <td className="py-3 px-3 align-top max-w-[260px]">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-block rounded-md bg-[#f2f2ef] px-2 py-0.5 text-[11px] font-medium text-[#111111]">
                              {p.region}
                            </span>
                            <button
                              type="button"
                              onClick={() => onJumpToMapPoint(p.id)}
                              title="Показати точку на інтерактивній карті"
                              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#5e5f5c] hover:text-[#111111] cursor-pointer"
                            >
                              <MapPin className="w-3 h-3" />
                              На карті
                            </button>
                          </div>
                          {p.address && (
                            <div className="text-[11px] text-[#5e5f5c] mt-1 truncate">
                              {p.address}
                            </div>
                          )}
                        </td>

                        {/* Inline Colleague Select */}
                        <td className="py-3 px-3 align-top">
                          <select
                            value={p.assignedToEmail ?? ''}
                            onChange={(e) => {
                              const nextEmail = e.target.value;
                              if (!nextEmail) {
                                void onAssignColleagueBulk([p.id], null, null);
                              } else {
                                const found = colleagues.find((c) => c.email === nextEmail);
                                void onAssignColleagueBulk(
                                  [p.id],
                                  nextEmail,
                                  found?.displayName ?? nextEmail,
                                );
                              }
                            }}
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:outline-none cursor-pointer transition ${
                              p.assignedToEmail
                                ? p.assignedToEmail === currentUserEmail
                                  ? 'bg-[#fef7d6]/60 border-[#e9cb45] text-[#111111]'
                                  : 'bg-[#f8f8f6] border-[#e3e3df] text-[#111111]'
                                : 'bg-white border-dashed border-[#cfcfc9] text-[#8a8b87]'
                            }`}
                          >
                            <option value="">— Не закріплено —</option>
                            {colleagues.map((c) => (
                              <option key={c.id} value={c.email}>
                                {c.displayName.split('—')[0]?.trim()}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Monthly ТО Status & 1-click Toggle */}
                        <td className="py-3 px-3 align-top">
                          <div className="flex items-center justify-between gap-2">
                            {st === 'completed' && doneEvt ? (
                              <div className="min-w-0">
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#ecfdf3] text-[#15803d] px-2 py-0.5 text-[11px] font-semibold">
                                  ✓ Виконано
                                </span>
                                <div className="text-[11px] text-[#5e5f5c] truncate mt-0.5">
                                  {doneEvt.performedByName?.split('—')[0]?.trim() ??
                                    doneEvt.performedByEmail}
                                </div>
                              </div>
                            ) : st === 'planned' && plannedEvt ? (
                              <div className="min-w-0">
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#fef7d6] text-[#7a6000] px-2 py-0.5 text-[11px] font-semibold">
                                  План · {formatDateUk(plannedEvt.scheduledDate)}
                                </span>
                                <div className="text-[11px] text-[#5e5f5c] truncate mt-0.5">
                                  {plannedEvt.title}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#8a8b87]">
                                Записів немає
                              </span>
                            )}

                            {st !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => void onToggleSingleComplete(p)}
                                title="Відмітити ТО виконаним за обраний місяць"
                                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111] px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                ТО
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Row Actions */}
                        <td className="py-3 pl-3 pr-4 align-top text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenPointDrawer(p.id)}
                              title="Відкрити журнал ТО та коментарі"
                              className="inline-flex items-center gap-1 rounded-lg hover:bg-[#f2f2ef] px-2 py-1 text-[11px] font-medium text-[#4a4b48] hover:text-[#111111] cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span className="font-mono-num">{p.comments.length}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onToggleInRoute(p)}
                              title={
                                routeNum !== null
                                  ? `У маршруті (#${routeNum})`
                                  : 'Додати точку в маршрут'
                              }
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                                routeNum !== null
                                  ? 'bg-[#131515] text-[#fdd746]'
                                  : 'hover:bg-[#f2f2ef] text-[#4a4b48] hover:text-[#111111]'
                              }`}
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              {routeNum !== null && (
                                <span className="font-mono-num">#{routeNum}</span>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onEditPoint(p)}
                              title="Редагувати об’єкт"
                              className="p-1.5 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#f2f2ef] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Видалити об’єкт «${p.title}»?`)) {
                                  void onDeletePoints([p.id]);
                                }
                              }}
                              title="Видалити об’єкт"
                              className="p-1.5 rounded-lg text-[#8a8b87] hover:text-[#b42318] hover:bg-[#fef3f2] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile Structured Table Cards (< md) */}
        <div className="md:hidden space-y-2.5 pb-6">
          {visibleRows.length === 0 ? (
            <div className="rounded-2xl border border-[#e3e3df] bg-white py-10 px-4 text-center text-xs text-[#767773]">
              За обраними фільтрами об’єктів не знайдено.
            </div>
          ) : (
            visibleRows.map((p) => {
              const isChecked = checkedIds.has(p.id);
              const st = getPointStateForMonth(p, selectedMonth);
              const routeNum = routeOrderByPointId.get(p.id) ?? null;

              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border bg-white p-3.5 space-y-2.5 ${
                    isChecked ? 'border-[#111111]' : 'border-[#e3e3df]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleCheckOne(p.id)}
                      className="mt-1 rounded border-[#cfcfc9] accent-[#131515] w-4 h-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenPointDrawer(p.id)}
                        className="text-left text-sm font-semibold text-[#111111] leading-snug"
                      >
                        {p.title}
                      </button>
                      <StatusBadges point={p} month={selectedMonth} statuses={statuses} />
                      <div className="text-xs text-[#666666] mt-0.5">
                        {p.region}
                        {p.address ? ` · ${p.address}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditPoint(p)}
                      className="p-1.5 rounded-lg text-[#666666] touch-manipulation"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Mobile Inline Colleague Selector */}
                  <div className="flex items-center gap-2 rounded-xl bg-[#f8f8f6] px-2.5 py-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#666666] shrink-0" />
                    <select
                      value={p.assignedToEmail ?? ''}
                      onChange={(e) => {
                        const nextEmail = e.target.value;
                        if (!nextEmail) {
                          void onAssignColleagueBulk([p.id], null, null);
                        } else {
                          const found = colleagues.find((c) => c.email === nextEmail);
                          void onAssignColleagueBulk(
                            [p.id],
                            nextEmail,
                            found?.displayName ?? nextEmail,
                          );
                        }
                      }}
                      className="flex-1 bg-transparent text-xs font-medium text-[#111111] focus:outline-none"
                    >
                      <option value="">— Не закріплено —</option>
                      {colleagues.map((c) => (
                        <option key={c.id} value={c.email}>
                          {c.displayName.split('—')[0]?.trim()}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onJumpToMapPoint(p.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#f2f2ef] px-2.5 py-1 text-[11px] font-medium text-[#111111] touch-manipulation"
                      >
                        <MapPin className="w-3 h-3" />
                        Карта
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPointDrawer(p.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#f2f2ef] px-2.5 py-1 text-[11px] font-medium text-[#111111] touch-manipulation"
                      >
                        <MessageSquare className="w-3 h-3" />
                        {p.comments.length}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleInRoute(p)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium touch-manipulation ${
                          routeNum !== null
                            ? 'bg-[#131515] text-[#fdd746]'
                            : 'bg-[#f2f2ef] text-[#111111]'
                        }`}
                      >
                        <Navigation className="w-3 h-3" />
                        {routeNum !== null ? `#${routeNum}` : 'Маршрут'}
                      </button>
                    </div>

                    {st === 'completed' ? (
                      <span className="rounded-full bg-[#ecfdf3] text-[#15803d] px-2.5 py-1 text-[11px] font-semibold">
                        ✓ Виконано
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onToggleSingleComplete(p)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#fdd746] text-[#111111] px-3 py-1 text-[11px] font-semibold touch-manipulation"
                      >
                        <Check className="w-3 h-3" />
                        ТО
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
