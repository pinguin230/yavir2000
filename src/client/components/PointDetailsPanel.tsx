import { districtOf, type District } from '../lib/districts.js';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Navigation,
  Pencil,
  Plus,
  Send,
  Trash2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AuthorizedUserDto,
  CreateEventInput,
  ServiceEventDto,
  ServicePointDto,
  ServiceStatus,
  ListItemDto,
} from '../../shared/schemas.js';
import {
  buildRecentMonthsOptions,
  formatDateTimeUk,
  formatDateUk,
  formatServiceMonth,
  getCurrentYearMonth,
} from '../lib/months.js';
import { AssigneePicker } from './AssigneePicker.js';
import { isAssignedTo, type Assignee } from '../../shared/schemas.js';
import { NamedListPicker } from './NamedListPicker.js';

interface PointDetailsPanelProps {
  token: string;
  canEditLists: boolean;
  statuses: ListItemDto[];
  onSetCustomStatus: (eventId: string, customStatusId: number | null) => Promise<void>;
  districts: District[];
  onSetDistrict: (pointId: string, districtId: number | null) => Promise<void>;
  point: ServicePointDto;
  selectedMonth: string | 'all';
  colleagues: AuthorizedUserDto[];
  currentUserEmail: string | null;
  routeStopNumber: number | null;
  isFullscreen?: boolean;
  onToggleInRoute: (point: ServicePointDto) => void;
  onSetAssignees: (pointId: string, assignees: Assignee[]) => Promise<void>;
  onClose: () => void;
  onEditPoint: (point: ServicePointDto) => void;
  onDeletePoint: (pointId: string) => Promise<void>;
  onCreateEvent: (pointId: string, input: CreateEventInput) => Promise<void>;
  onToggleEventStatus: (
    event: ServiceEventDto,
    nextStatus: ServiceStatus,
    notes?: string,
  ) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onUndoComplete: (point: ServicePointDto, month: string) => Promise<void>;
  onAddComment: (pointId: string, content: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join('') || 'ЯВ';
}

export function PointDetailsPanel({
  token,
  canEditLists,
  statuses,
  onSetCustomStatus,
  districts,
  onSetDistrict,
  point,
  selectedMonth,
  colleagues,
  currentUserEmail,
  routeStopNumber,
  isFullscreen,
  onToggleInRoute,
  onSetAssignees,
  onClose,
  onEditPoint,
  onDeletePoint,
  onCreateEvent,
  onToggleEventStatus,
  onDeleteEvent,
  onUndoComplete,
  onAddComment,
  onDeleteComment,
}: PointDetailsPanelProps) {
  const activeMonth = selectedMonth === 'all' ? getCurrentYearMonth() : selectedMonth;
  const [activeTab, setActiveTab] = useState<'service' | 'notes'>('service');

  const [showEventForm, setShowEventForm] = useState(false);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtMonth, setEvtMonth] = useState(activeMonth);
  const [evtDate, setEvtDate] = useState('');
  const [evtStatus, setEvtStatus] = useState<ServiceStatus>('planned');
  const [evtNotes, setEvtNotes] = useState('');
  const [evtCustomStatus, setEvtCustomStatus] = useState<number | null>(null);
  const [savingEvt, setSavingEvt] = useState(false);

  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const [commentText, setCommentText] = useState('');

  // Mobile bottom sheet: swipe down collapses to the title, once more closes
  const [collapsed, setCollapsed] = useState(false);
  const dragStartY = useRef<number | null>(null);
  useEffect(() => setCollapsed(false), [point.id]);

  function handleDragEnd(y: number) {
    if (dragStartY.current === null) return;
    const delta = y - dragStartY.current;
    dragStartY.current = null;
    if (delta > 40) {
      if (collapsed) onClose();
      else setCollapsed(true);
    } else if (delta < -40) {
      setCollapsed(false);
    } else {
      setCollapsed((v) => !v);
    }
  }
  const [savingComment, setSavingComment] = useState(false);

  const monthOptions = buildRecentMonthsOptions(activeMonth);
  const activeMonthEvents = point.events.filter((e) => e.serviceMonth === activeMonth);
  const pendingInActiveMonth = activeMonthEvents.find((e) => e.status === 'planned');
  const completedInActiveMonth = activeMonthEvents.find((e) => e.status === 'completed');

  async function handleQuickCompleteForMonth() {
    setQuickBusy(true);
    try {
      if (pendingInActiveMonth) {
        await onToggleEventStatus(pendingInActiveMonth, 'completed');
      } else {
        const today = new Date().toISOString().slice(0, 10);
        await onCreateEvent(point.id, {
          title: `Планове технічне обслуговування (${formatServiceMonth(activeMonth)})`,
          serviceMonth: activeMonth,
          scheduledDate: today,
          status: 'completed',
          notes: '',
        });
      }
    } finally {
      setQuickBusy(false);
    }
  }

  async function handleAssigneesChange(next: Assignee[]) {
    setAssignBusy(true);
    try {
      await onSetAssignees(point.id, next);
    } finally {
      setAssignBusy(false);
    }
  }

  const me = colleagues.find((c) => c.email === currentUserEmail);

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    if (!evtTitle.trim()) return;
    setSavingEvt(true);
    try {
      await onCreateEvent(point.id, {
        title: evtTitle.trim(),
        serviceMonth: evtMonth,
        scheduledDate: evtDate ? evtDate : null,
        status: evtStatus,
        notes: evtNotes.trim(),
        customStatusId: evtStatus === 'planned' ? evtCustomStatus : null,
      });
      setEvtCustomStatus(null);
      setEvtTitle('');
      setEvtDate('');
      setEvtNotes('');
      setEvtStatus('planned');
      setShowEventForm(false);
    } finally {
      setSavingEvt(false);
    }
  }

  async function handleToggle(evt: ServiceEventDto) {
    setBusyEventId(evt.id);
    try {
      const nextStatus: ServiceStatus = evt.status === 'completed' ? 'planned' : 'completed';
      await onToggleEventStatus(evt, nextStatus);
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleSaveEventNote(evt: ServiceEventDto) {
    setBusyEventId(evt.id);
    try {
      await onToggleEventStatus(evt, evt.status, noteDraft.trim());
      setEditingNoteId(null);
    } finally {
      setBusyEventId(null);
    }
  }

  async function submitComment() {
    if (!commentText.trim() || savingComment) return;
    setSavingComment(true);
    try {
      await onAddComment(point.id, commentText.trim());
      setCommentText('');
    } finally {
      setSavingComment(false);
    }
  }

  function handleCommentKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      void submitComment();
    }
  }

  return (
    <aside
      className={`fixed inset-x-0 ${
        isFullscreen ? 'bottom-0 pb-[env(safe-area-inset-bottom)]' : 'bottom-14'
      } top-auto max-h-[78dvh] rounded-t-3xl border-t md:static md:pb-0 md:max-h-none md:rounded-none md:border-t-0 md:w-[420px] lg:w-[440px] shrink-0 md:border-l border-[#dcdcd6] bg-white flex flex-col md:h-full overflow-hidden shadow-[0_-12px_36px_rgba(17,17,17,0.16)] md:shadow-[-8px_0_28px_rgba(17,17,17,0.04)] z-[1200] md:z-20`}
    >
      {/* Mobile Bottom-Sheet Handle */}
      <div
        role="button"
        aria-label={collapsed ? 'Розгорнути картку' : 'Згорнути картку'}
        onPointerDown={(e) => {
          dragStartY.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => handleDragEnd(e.clientY)}
        onPointerCancel={() => {
          dragStartY.current = null;
        }}
        className="md:hidden shrink-0 pt-3 pb-2.5 flex justify-center cursor-grab touch-none"
      >
        <div className="w-10 h-1 rounded-full bg-[#d4d4cf]" />
      </div>

      {/* Object Passport Header */}
      <div className="px-4 sm:px-5 pt-0 md:pt-4 pb-3 border-b border-[#ecece8]">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <select
                aria-label="Район"
                value={point.districtId ?? ''}
                onChange={(e) =>
                  void onSetDistrict(point.id, e.target.value ? Number(e.target.value) : null)
                }
                className="rounded-full bg-[#f3f3f0] px-2 py-0.5 text-[11px] font-medium text-[#111111] cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#111111]"
              >
                <option value="">
                  {districtOf({ ...point, districtId: null }, districts)?.name ?? 'Поза областю'} (за адресою)
                </option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <h2 className="text-[15px] font-semibold text-[#111111] leading-snug">
              {point.title}
            </h2>
            {point.address && (
              <p className="text-xs text-[#666666] mt-0.5">{point.address}</p>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onEditPoint(point)}
              title="Редагувати об’єкт"
              className="p-2 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#f3f3f0] transition cursor-pointer touch-manipulation"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Видалити об’єкт «${point.title}» та його журнал?`)) {
                  void onDeletePoint(point.id);
                }
              }}
              title="Видалити об’єкт"
              className="p-2 rounded-lg text-[#666666] hover:text-[#b42318] hover:bg-[#fef3f2] transition cursor-pointer touch-manipulation"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Закрити"
              className="p-2 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#f3f3f0] transition cursor-pointer touch-manipulation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Route Action + External Navigation + Colleague Assignment Row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleInRoute(point)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer touch-manipulation ${
              routeStopNumber !== null
                ? 'bg-[#131515] text-[#fdd746]'
                : 'bg-[#f3f3f0] hover:bg-[#fdd746] text-[#111111]'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            {routeStopNumber !== null
              ? `У маршруті (#${routeStopNumber})`
              : '+ Додати в маршрут'}
          </button>

          <a
            href={`https://www.google.com/maps?q=${point.latitude},${point.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-[#f3f3f0] hover:bg-[#e7e7e2] px-3 py-1.5 text-xs font-medium text-[#333432] transition touch-manipulation"
          >
            Google Карти
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className={collapsed ? 'hidden md:contents' : 'contents'}>
        {/* Assignees: any number of colleagues */}
        <div className="mt-2.5 flex items-start gap-2">
          <UserCheck className="w-3.5 h-3.5 mt-2.5 text-[#5e5f5c] shrink-0" />
          <div className="flex-1 min-w-0">
            <AssigneePicker
              colleagues={colleagues}
              value={point.assignees}
              currentUserEmail={currentUserEmail}
              disabled={assignBusy}
              onChange={(next) => void handleAssigneesChange(next)}
            />
          </div>
          {me && !isAssignedTo(point, me.email) && (
            <button
              type="button"
              disabled={assignBusy}
              onClick={() =>
                void handleAssigneesChange([
                  ...point.assignees,
                  { email: me.email, name: me.displayName },
                ])
              }
              className="shrink-0 mt-1.5 rounded-full bg-[#f0f0ed] hover:bg-[#fdd746] px-2 py-1 text-[10px] font-semibold text-[#111111] transition cursor-pointer touch-manipulation"
            >
              + Я
            </button>
          )}
        </div>


        {/* Quick 1-Tap Completion Banner for Active Month */}
        <div className="mt-2.5">
          {pendingInActiveMonth ? (
            <div className="rounded-xl bg-[#fef7d6] border border-[#f2d24b] p-2.5 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-[#6e5600] uppercase tracking-wide">
                  {formatServiceMonth(activeMonth)} ·{' '}
                  {statuses.find((s) => s.id === pendingInActiveMonth.customStatusId)?.name ?? 'У графіку'}
                </div>
                <div className="text-xs font-medium text-[#111111] truncate">
                  {pendingInActiveMonth.title}
                </div>
              </div>
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => void handleQuickCompleteForMonth()}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#131515] hover:bg-black text-white px-3.5 py-2 text-xs font-medium transition cursor-pointer touch-manipulation"
              >
                <Check className="w-3.5 h-3.5 text-[#fdd746]" />
                {quickBusy ? '...' : 'Виконано'}
              </button>
            </div>
          ) : completedInActiveMonth ? (
            <div className="rounded-xl bg-[#ecfdf3] border border-[#abefc6] px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#15803d]">
                  ✓ Обслуговано у {formatServiceMonth(activeMonth)}
                </div>
                <div className="text-[11px] text-[#4a4b48] truncate">
                  {completedInActiveMonth.performedByName ?? completedInActiveMonth.performedByEmail} ·{' '}
                  {formatDateTimeUk(completedInActiveMonth.completedAt)}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void onUndoComplete(point, activeMonth)}
                title="Зняти позначку «ТО виконано»"
                className="rounded-full bg-white border border-[#dcdcd6] hover:border-[#b42318] hover:text-[#b42318] text-[#5e5f5c] px-2.5 py-1 text-[11px] font-medium cursor-pointer touch-manipulation"
              >
                Скасувати
              </button>
              <button
                type="button"
                onClick={() => {
                  setEvtMonth(activeMonth);
                  setActiveTab('service');
                  setShowEventForm(true);
                }}
                className="shrink-0 rounded-full bg-white border border-[#abefc6] text-[#15803d] px-2.5 py-1 text-[11px] font-medium cursor-pointer touch-manipulation"
              >
                + Ще
              </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#f6f6f4] border border-[#e3e3df] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-xs text-[#5e5f5c]">
                За <strong className="text-[#111111]">{formatServiceMonth(activeMonth)}</strong> ТО ще немає
              </span>
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => void handleQuickCompleteForMonth()}
                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111] px-3 py-1.5 text-xs font-semibold transition cursor-pointer touch-manipulation"
              >
                <Check className="w-3.5 h-3.5" />
                {quickBusy ? '...' : 'ТО виконано'}
              </button>
            </div>
          )}
        </div>

        {/* Clean Segmented Tabs */}
        <div className="mt-3 grid grid-cols-2 p-1 rounded-full bg-[#f2f2ef]">
          <button
            type="button"
            onClick={() => setActiveTab('service')}
            className={`rounded-full py-1.5 text-xs font-medium transition cursor-pointer touch-manipulation ${
              activeTab === 'service'
                ? 'bg-white text-[#111111] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                : 'text-[#666666] hover:text-[#111111]'
            }`}
          >
            Обслуговування ({point.events.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notes')}
            className={`rounded-full py-1.5 text-xs font-medium transition cursor-pointer touch-manipulation ${
              activeTab === 'notes'
                ? 'bg-white text-[#111111] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                : 'text-[#666666] hover:text-[#111111]'
            }`}
          >
            Замітки ({point.comments.length})
          </button>
        </div>
        </div>
      </div>

      {/* Tab Body */}
      <div className={collapsed ? 'hidden md:contents' : 'contents'}>
      {activeTab === 'service' ? (
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#666666]">Журнал ТО</span>
            <button
              type="button"
              onClick={() => {
                setEvtMonth(activeMonth);
                setShowEventForm((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#131515] hover:bg-black text-white px-3 py-1.5 text-xs font-medium transition cursor-pointer touch-manipulation"
            >
              <Plus className="w-3.5 h-3.5 text-[#fdd746]" />
              Запланувати / додати ТО
            </button>
          </div>

          {showEventForm && (
            <form
              onSubmit={handleCreateEvent}
              className="rounded-2xl border border-[#111111] bg-[#fafaf8] p-3.5 space-y-2.5"
            >
              <div>
                <label className="block text-[11px] font-medium text-[#4a4b48] mb-1">
                  Зміст робіт *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={evtTitle}
                  onChange={(e) => setEvtTitle(e.target.value)}
                  placeholder="Напр.: Регламентна перевірка ППК та заміна АКБ"
                  className="w-full rounded-xl bg-white border border-[#dcdcd6] px-3 py-2 text-base sm:text-xs text-[#111111] placeholder:text-[#999994] focus:outline-none focus:border-[#111111]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#4a4b48] mb-1">
                    Місяць ТО
                  </label>
                  <select
                    value={evtMonth}
                    onChange={(e) => setEvtMonth(e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#dcdcd6] px-2.5 py-2 text-sm sm:text-xs text-[#111111] focus:outline-none focus:border-[#111111]"
                  >
                    {monthOptions.map((ym) => (
                      <option key={ym} value={ym}>
                        {formatServiceMonth(ym)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#4a4b48] mb-1">
                    Дата виїзду
                  </label>
                  <input
                    type="date"
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#dcdcd6] px-2.5 py-2 text-sm sm:text-xs text-[#111111] focus:outline-none focus:border-[#111111]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEvtStatus('planned')}
                  className={`rounded-xl py-2 text-xs font-medium border transition cursor-pointer touch-manipulation ${
                    evtStatus === 'planned'
                      ? 'bg-[#fef7d6] border-[#111111] text-[#111111]'
                      : 'bg-white border-[#dcdcd6] text-[#666666]'
                  }`}
                >
                  Заплановано
                </button>
                <button
                  type="button"
                  onClick={() => setEvtStatus('completed')}
                  className={`rounded-xl py-2 text-xs font-medium border transition cursor-pointer touch-manipulation ${
                    evtStatus === 'completed'
                      ? 'bg-[#ecfdf3] border-[#15803d] text-[#15803d]'
                      : 'bg-white border-[#dcdcd6] text-[#666666]'
                  }`}
                >
                  Вже виконано
                </button>
              </div>

              {evtStatus === 'planned' && (
                <NamedListPicker
                  token={token}
                  list="statuses"
                  canEdit={canEditLists}
                  selectedIds={evtCustomStatus === null ? [] : [evtCustomStatus]}
                  onPick={(item) =>
                    setEvtCustomStatus((current) => (current === item.id ? null : item.id))
                  }
                  onRemoved={(id) => setEvtCustomStatus((current) => (current === id ? null : current))}
                />
              )}

              <textarea
                rows={2}
                value={evtNotes}
                onChange={(e) => setEvtNotes(e.target.value)}
                placeholder="Технічна замітка (показники живлення, деталі)..."
                className="w-full rounded-xl bg-white border border-[#dcdcd6] px-3 py-2 text-base sm:text-xs text-[#111111] placeholder:text-[#999994] focus:outline-none focus:border-[#111111] resize-none"
              />

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEventForm(false)}
                  className="rounded-full px-3 py-1.5 text-xs font-medium text-[#666666] hover:text-[#111111] cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingEvt}
                  className="rounded-full bg-[#131515] hover:bg-black disabled:opacity-50 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  {savingEvt ? 'Збереження...' : 'Зберегти'}
                </button>
              </div>
            </form>
          )}

          {point.events.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dcdcd6] py-8 px-4 text-center text-xs text-[#767773]">
              Журнал технічного обслуговування порожній.
            </div>
          ) : (
            <div className="space-y-2.5">
              {point.events.map((evt) => {
                const isDone = evt.status === 'completed';
                const isCurrentFilterMonth =
                  selectedMonth !== 'all' && evt.serviceMonth === selectedMonth;

                return (
                  <div
                    key={evt.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      isCurrentFilterMonth
                        ? 'border-[#111111] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.04)]'
                        : 'border-[#e3e3df] bg-[#fcfcfb]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="inline-block text-[11px] font-semibold text-[#111111] bg-[#f0f0ed] px-2 py-0.5 rounded-md">
                            {formatServiceMonth(evt.serviceMonth)}
                          </span>
                          {isDone ? (
                            <span className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#ecfdf3] text-[#15803d]">
                              Виконано
                            </span>
                          ) : (
                            <select
                              aria-label="Статус робіт"
                              value={evt.customStatusId ?? ''}
                              onChange={(e) =>
                                void onSetCustomStatus(
                                  evt.id,
                                  e.target.value ? Number(e.target.value) : null,
                                )
                              }
                              className="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-[#fef7d6] text-[#7a6000] cursor-pointer focus:outline-none"
                            >
                              <option value="">Заплановано</option>
                              {statuses.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="text-[13px] font-semibold text-[#111111] leading-snug">
                          {evt.title}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyEventId === evt.id}
                          onClick={() => void handleToggle(evt)}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer touch-manipulation ${
                            isDone
                              ? 'bg-[#f2f2ef] hover:bg-[#e5e5e0] text-[#111111]'
                              : 'bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111]'
                          }`}
                        >
                          {isDone ? (
                            'Скасувати'
                          ) : (
                            <>
                              <Check className="w-3 h-3" />
                              Виконано
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteEvent(evt.id)}
                          title="Видалити запис"
                          className="p-1.5 rounded-lg text-[#8a8b87] hover:text-[#b42318] transition cursor-pointer touch-manipulation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 space-y-1 text-[11px] text-[#5e5f5c]">
                      {evt.scheduledDate && (
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3 h-3 text-[#8a8b87]" />
                          <span>Планова дата: </span>
                          <span className="font-mono-num text-[#111111]">
                            {formatDateUk(evt.scheduledDate)}
                          </span>
                        </div>
                      )}
                      {isDone && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[#15803d]">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <User className="w-3 h-3" />
                            {evt.performedByName ?? evt.performedByEmail ?? 'Інженер'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#5e5f5c] font-mono-num">
                            <Clock className="w-3 h-3" />
                            {formatDateTimeUk(evt.completedAt)}
                          </span>
                        </div>
                      )}
                    </div>

                    {editingNoteId === evt.id ? (
                      <div className="mt-2.5 space-y-1.5">
                        <textarea
                          rows={2}
                          autoFocus
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Внесіть технічну замітку..."
                          className="w-full rounded-xl bg-white border border-[#111111] px-2.5 py-1.5 text-base sm:text-xs text-[#111111] focus:outline-none resize-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="text-[11px] text-[#666666] px-2 py-1 cursor-pointer"
                          >
                            Скасувати
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEventNote(evt)}
                            className="rounded-full bg-[#131515] text-white text-[11px] font-medium px-3 py-1 cursor-pointer"
                          >
                            Зберегти
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 pt-2 border-t border-[#efefe9] flex items-start justify-between gap-2">
                        <p className="text-xs text-[#3a3b38] whitespace-pre-wrap leading-relaxed">
                          {evt.notes ? (
                            evt.notes
                          ) : (
                            <span className="text-[#999994]">Замітку до виїзду не додано</span>
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(evt.id);
                            setNoteDraft(evt.notes);
                          }}
                          className="text-[11px] font-medium text-[#5e5f5c] hover:text-[#111111] underline underline-offset-2 shrink-0 cursor-pointer"
                        >
                          {evt.notes ? 'Змінити' : '+ Замітка'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Tab 2: Comments & Field Notes */
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-2.5">
            {point.comments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#dcdcd6] py-8 px-4 text-center text-xs text-[#767773]">
                Поки що немає робочих коментарів по цьому об’єкту.
              </div>
            ) : (
              point.comments.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-[#e6e6e1] bg-[#fafaf8] p-3 flex items-start gap-2.5"
                >
                  <div className="w-7 h-7 rounded-full bg-[#131515] text-[#fdd746] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {getInitials(c.authorName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111111] truncate">
                        {c.authorName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-[#767773] font-mono-num">
                          {formatDateTimeUk(c.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void onDeleteComment(c.id)}
                          title="Видалити коментар"
                          className="text-[#999994] hover:text-[#b42318] cursor-pointer p-1"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#333432] whitespace-pre-wrap leading-relaxed mt-1">
                      {c.content}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitComment();
            }}
            className="p-3 border-t border-[#ecece8] bg-[#fafaf8]"
          >
            <div className="flex items-end gap-2 rounded-2xl bg-white border border-[#dcdcd6] focus-within:border-[#111111] px-3 py-1.5 transition">
              <textarea
                rows={2}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={handleCommentKeyDown}
                placeholder="Написати замітку для колег..."
                className="w-full bg-transparent text-base sm:text-xs text-[#111111] placeholder:text-[#8a8b87] focus:outline-none resize-none"
              />
              <button
                type="submit"
                disabled={savingComment || !commentText.trim()}
                className="shrink-0 h-9 w-9 rounded-full bg-[#131515] hover:bg-black disabled:opacity-30 text-[#fdd746] flex items-center justify-center transition cursor-pointer touch-manipulation"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}
      </div>
    </aside>
  );
}
