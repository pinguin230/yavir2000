import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquarePlus,
  Pencil,
  Plus,
  Trash2,
  User,
  Calendar,
  X,
  Wrench,
} from 'lucide-react';
import type {
  CreateEventInput,
  ServiceEventDto,
  ServicePointDto,
  ServiceStatus,
} from '../../shared/schemas.js';
import {
  buildRecentMonthsOptions,
  formatDateTimeUk,
  formatDateUk,
  formatServiceMonth,
  getCurrentYearMonth,
} from '../lib/months.js';

interface PointDetailsPanelProps {
  point: ServicePointDto;
  selectedMonth: string | 'all';
  onClose: () => void;
  onEditPoint: (point: ServicePointDto) => void;
  onDeletePoint: (pointId: string) => Promise<void>;
  onCreateEvent: (pointId: string, input: CreateEventInput) => Promise<void>;
  onToggleEventStatus: (event: ServiceEventDto, nextStatus: ServiceStatus, notes?: string) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onAddComment: (pointId: string, content: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
}

export function PointDetailsPanel({
  point,
  selectedMonth,
  onClose,
  onEditPoint,
  onDeletePoint,
  onCreateEvent,
  onToggleEventStatus,
  onDeleteEvent,
  onAddComment,
  onDeleteComment,
}: PointDetailsPanelProps) {
  const defaultMonth = selectedMonth === 'all' ? getCurrentYearMonth() : selectedMonth;
  const [showEventForm, setShowEventForm] = useState(false);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtMonth, setEvtMonth] = useState(defaultMonth);
  const [evtDate, setEvtDate] = useState('');
  const [evtStatus, setEvtStatus] = useState<ServiceStatus>('planned');
  const [evtNotes, setEvtNotes] = useState('');
  const [savingEvt, setSavingEvt] = useState(false);

  const [commentText, setCommentText] = useState('');
  const [savingComment, setSavingComment] = useState(false);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const monthOptions = buildRecentMonthsOptions(defaultMonth);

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
      });
      setEvtTitle('');
      setEvtDate('');
      setEvtNotes('');
      setEvtStatus('planned');
      setShowEventForm(false);
    } finally {
      setSavingEvt(false);
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSavingComment(true);
    try {
      await onAddComment(point.id, commentText.trim());
      setCommentText('');
    } finally {
      setSavingComment(false);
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

  return (
    <aside className="w-full lg:w-[430px] shrink-0 border-l border-slate-800 bg-slate-900/95 flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {point.region}
            </span>
            <a
              href={`https://www.google.com/maps?q=${point.latitude},${point.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-400"
            >
              Маршрут
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <h2 className="text-base font-semibold text-white leading-snug">{point.title}</h2>
          {point.address && (
            <p className="text-xs text-slate-400 mt-0.5">{point.address}</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onEditPoint(point)}
            title="Редагувати об’єкт"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Видалити об’єкт «${point.title}» та всю його історію?`)) {
                void onDeletePoint(point.id);
              }
            }}
            title="Видалити об’єкт"
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Закрити картку"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {point.description && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 leading-relaxed">
            <div className="text-[11px] font-medium text-slate-500 mb-1">
              Обладнання та опис системи:
            </div>
            {point.description}
          </div>
        )}

        {/* Section 1: Service Events */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Обслуговування ({point.events.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setEvtMonth(defaultMonth);
                setShowEventForm((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 px-2.5 py-1 text-xs font-medium transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Додати ТО
            </button>
          </div>

          {showEventForm && (
            <form
              onSubmit={handleCreateEvent}
              className="mb-3 rounded-xl border border-emerald-500/30 bg-slate-950 p-3.5 space-y-2.5"
            >
              <input
                type="text"
                required
                minLength={2}
                value={evtTitle}
                onChange={(e) => setEvtTitle(e.target.value)}
                placeholder="Що потрібно зробити / зроблено (напр. ТО сигналізації)"
                className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Місяць ТО</label>
                  <select
                    value={evtMonth}
                    onChange={(e) => setEvtMonth(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {monthOptions.map((ym) => (
                      <option key={ym} value={ym}>
                        {formatServiceMonth(ym)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Дата виїзду</label>
                  <input
                    type="date"
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Статус</label>
                <select
                  value={evtStatus}
                  onChange={(e) => setEvtStatus(e.target.value as ServiceStatus)}
                  className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="planned">Заплановано</option>
                  <option value="completed">Вже виконано (зафіксувати за мною)</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={evtNotes}
                onChange={(e) => setEvtNotes(e.target.value)}
                placeholder="Замітка до обслуговування (акти, замінені деталі, деталі виїзду)..."
                className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEventForm(false)}
                  className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingEvt}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1 text-xs font-medium text-white cursor-pointer"
                >
                  {savingEvt ? 'Збереження...' : 'Зберегти'}
                </button>
              </div>
            </form>
          )}

          {point.events.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
              Записів про обслуговування ще немає. Додайте планове або виконане ТО.
            </div>
          ) : (
            <div className="space-y-2.5">
              {point.events.map((evt) => {
                const isDone = evt.status === 'completed';
                const isHighlightedMonth =
                  selectedMonth !== 'all' && evt.serviceMonth === selectedMonth;

                return (
                  <div
                    key={evt.id}
                    className={`rounded-xl border p-3 transition ${
                      isDone
                        ? 'border-emerald-500/30 bg-emerald-950/20'
                        : 'border-amber-500/30 bg-amber-950/15'
                    } ${isHighlightedMonth ? 'ring-1 ring-emerald-500/40' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <span className="inline-block text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 mb-1">
                          {formatServiceMonth(evt.serviceMonth)}
                        </span>
                        <div className="text-xs font-semibold text-white leading-snug">
                          {evt.title}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyEventId === evt.id}
                          onClick={() => void handleToggle(evt)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                            isDone
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          }`}
                        >
                          {isDone ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Виконано
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              Відмітити ТО
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteEvent(evt.id)}
                          title="Видалити запис ТО"
                          className="p-1 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1 text-[11px] text-slate-400">
                      {evt.scheduledDate && (
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          <span>Планова дата: {formatDateUk(evt.scheduledDate)}</span>
                        </div>
                      )}
                      {isDone && (
                        <>
                          <div className="flex items-center gap-1.5 text-emerald-300/90">
                            <User className="w-3 h-3" />
                            <span>
                              Виконав: {evt.performedByName ?? evt.performedByEmail ?? '—'}
                            </span>
                          </div>
                          <div className="text-slate-400 pl-4.5">
                            Коли: {formatDateTimeUk(evt.completedAt)}
                          </div>
                        </>
                      )}
                    </div>

                    {editingNoteId === evt.id ? (
                      <div className="mt-2 space-y-1.5">
                        <textarea
                          rows={2}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Додайте замітку до цього обслуговування..."
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 resize-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="text-[11px] text-slate-400 hover:text-white px-2 py-0.5 cursor-pointer"
                          >
                            Скасувати
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEventNote(evt)}
                            className="rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] px-2.5 py-0.5 cursor-pointer"
                          >
                            Зберегти замітку
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-start justify-between gap-2">
                        <p className="text-xs text-slate-300 whitespace-pre-wrap">
                          {evt.notes ? (
                            evt.notes
                          ) : (
                            <span className="text-slate-500 italic">Без замітки до ТО</span>
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(evt.id);
                            setNoteDraft(evt.notes);
                          }}
                          className="text-[11px] text-slate-400 hover:text-emerald-400 shrink-0 cursor-pointer"
                        >
                          Замітка
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Comments & Object Notes */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <MessageSquarePlus className="w-4 h-4 text-sky-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Коментарі та робочі замітки ({point.comments.length})
            </h3>
          </div>

          <form onSubmit={handleAddComment} className="mb-3 space-y-2">
            <textarea
              rows={2}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Додати коментар для колег (коди, контакти, нюанси об’єкта)..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingComment || !commentText.trim()}
                className="rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-white transition cursor-pointer"
              >
                {savingComment ? 'Надсилання...' : 'Додати коментар'}
              </button>
            </div>
          </form>

          {point.comments.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-3">
              Коментарів по цьому об’єкту ще немає.
            </div>
          ) : (
            <div className="space-y-2">
              {point.comments.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-slate-200 truncate">
                      {c.authorName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-slate-500">
                        {formatDateTimeUk(c.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteComment(c.id)}
                        title="Видалити коментар"
                        className="text-slate-600 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {c.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
