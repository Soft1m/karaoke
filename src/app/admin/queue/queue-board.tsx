"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Avatar, Badge, Button, Icon, Input, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import type { AdminQueueItem } from "@/lib/data/queue";
import type { Enums } from "@/lib/supabase/database.types";
import { ConfirmButton } from "../confirm-button";
import { EmptyState } from "../data-table";
import { useAdminAction } from "../use-admin-action";
import { setApplicationStatusAction } from "../applications/actions";
import { advanceAction, removeAction, reorderAction, setStatusAction } from "./actions";

type Status = Enums<"queue_status">;
const statusTone = { waiting: "neutral", next: "violet", performing: "accent", completed: "success", skipped: "warning" } as const;

export function QueueBoard({ eventId, items, t }: { eventId: string; items: AdminQueueItem[]; t: Dictionary }) {
  const q = t.adminQueue;
  const [order, setOrder] = useState(items);
  const [search, setSearch] = useState("");
  const [showDone, setShowDone] = useState(false);
  const { pending, error, done, run } = useAdminAction();

  // Server is the source of truth: realtime refreshes replace local state, but not under the admin's hand mid-drag.
  const latest = useRef(items);
  const dragging = useRef(false);
  useEffect(() => {
    latest.current = items;
    if (!dragging.current) setOrder(items);
  }, [items]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return order;
    return order.filter((i) =>
      [i.owner_display_name, i.song_title, i.artist, ...i.participants.map((p) => p.display_name)].some((v) =>
        v.toLowerCase().includes(s),
      ),
    );
  }, [order, search]);

  const pendingCount = order.filter((i) => i.application_status === "pending").length;
  // On stage and next are pinned on top; finished songs move under a collapsible list so they don't bury the queue.
  const active = [...filtered.filter((i) => !isDone(i))].sort((a, b) => rank(a) - rank(b));
  const finished = filtered.filter(isDone);
  const doneOpen = showDone || !!search.trim();
  const movable = order.filter((i) => !isDone(i) && rank(i) === 2);
  const performing = order.find((i) => i.application_status !== "pending" && i.queue_status === "performing") ?? null;
  // Numbers match the public queue: the one on stage has none, "next" is 1.
  const numbers = new Map(
    [...order.filter((i) => !isDone(i))]
      .sort((a, b) => rank(a) - rank(b))
      .filter((i) => i.application_status !== "pending" && i.queue_status !== "performing")
      .map((i, n) => [i.id, n + 1]),
  );

  // dnd-kit speaks English by default
  const say = (text: string, id: UniqueIdentifier, over?: UniqueIdentifier) =>
    format(text, { name: order.find((i) => i.id === id)?.owner_display_name ?? "", n: movable.findIndex((i) => i.id === (over ?? id)) + 1, total: movable.length });
  const announcements: Announcements = {
    onDragStart: ({ active }) => say(q.dnd.picked, active.id),
    onDragOver: ({ active, over }) => (over ? say(q.dnd.moved, active.id, over.id) : undefined),
    onDragEnd: ({ active, over }) => say(q.dnd.dropped, active.id, over?.id),
    onDragCancel: ({ active }) => say(q.dnd.cancelled, active.id),
  };

  function onDragEnd(e: DragEndEvent) {
    dragging.current = false;
    const { active, over } = e;
    if (!over || active.id === over.id) return setOrder(latest.current);
    const from = order.findIndex((i) => i.id === active.id);
    const to = order.findIndex((i) => i.id === over.id);
    const next = arrayMove(order, from, to);
    setOrder(next); // optimistic
    run(() => reorderAction(eventId, next.map((i) => i.id)), {
      queue: true, // several quick moves in a row are all sent, in order
      onFail: () => setOrder(latest.current), // rejected by the server: show the real order again
    });
  }

  const row = (item: AdminQueueItem) => (
    <Row
      key={item.id}
      item={item}
      number={numbers.get(item.id) ?? null}
      performing={performing}
      // The order only matters for those still waiting; on stage, next and finished stay where they are.
      dragDisabled={!!search.trim() || isDone(item) || rank(item) < 2}
      t={t}
      busy={pending}
      onStatus={(status) => run(() => setStatusAction(item.id, status))}
      onRemove={() => run(() => removeAction(item.id))}
      onReview={(d) => run(() => setApplicationStatusAction(item.id, d))}
    />
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-lg border border-accent/40 bg-surface/90 p-4 sm:flex-row sm:items-center">
        <Button size="lg" onClick={() => run(() => advanceAction(eventId))} disabled={pending} className="shrink-0">
          {q.advance}
        </Button>
        <p className="text-sm text-muted">{q.advanceHint}</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          type="search"
          placeholder={q.search}
          aria-label={q.search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-xs"
        />
        <p className="text-sm text-muted">{search.trim() ? q.dragOffHint : q.dragHint}</p>
      </div>
      {pendingCount > 0 && <p className="text-sm text-warning">{format(q.pendingCount, { n: pendingCount })}</p>}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {q.error}
        </p>
      )}
      <p role="status" className="sr-only">
        {done ? t.common.saved : ""}
      </p>

      {order.length === 0 ? (
        <EmptyState title={q.empty} />
      ) : filtered.length === 0 ? (
        <EmptyState title={t.adminTable.nothingFound}>
          <Button variant="secondary" onClick={() => setSearch("")}>
            {t.adminTable.clearSearch}
          </Button>
        </EmptyState>
      ) : (
        // A fixed id keeps dnd-kit's generated aria ids equal on the server and in the browser.
        <DndContext
          id="admin-queue"
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{ announcements, screenReaderInstructions: { draggable: q.dnd.instructions } }}
          onDragStart={() => {
            dragging.current = true;
          }}
          onDragCancel={() => {
            dragging.current = false;
            setOrder(latest.current);
          }}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={active.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ol className={cn("space-y-2", pending && "opacity-80")}>{active.map(row)}</ol>
          </SortableContext>
          {finished.length > 0 && (
            <div className="space-y-2">
              <Button variant="secondary" size="sm" aria-expanded={doneOpen} disabled={!!search.trim()} onClick={() => setShowDone((v) => !v)}>
                <Icon name="play" size={14} className={cn("transition-transform", doneOpen && "rotate-90")} />
                {format(q.finished, { n: finished.length })}
              </Button>
              {doneOpen && <ol className={cn("space-y-2", pending && "opacity-80")}>{finished.map(row)}</ol>}
            </div>
          )}
        </DndContext>
      )}
    </div>
  );
}

const isDone = (i: AdminQueueItem) => i.application_status !== "pending" && (i.queue_status === "completed" || i.queue_status === "skipped");
const rank = (i: AdminQueueItem) => (i.application_status === "pending" ? 2 : i.queue_status === "performing" ? 0 : i.queue_status === "next" ? 1 : 2);

function Row({
  item,
  number,
  performing,
  dragDisabled,
  t,
  busy,
  onStatus,
  onRemove,
  onReview,
}: {
  item: AdminQueueItem;
  number: number | null;
  performing: AdminQueueItem | null;
  dragDisabled: boolean;
  t: Dictionary;
  busy: boolean;
  onStatus: (s: Status) => void;
  onRemove: () => void;
  onReview: (d: "approved" | "rejected") => void;
}) {
  const q = t.adminQueue;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: dragDisabled, attributes: { roleDescription: q.dragHandle } });
  const isPending = item.application_status === "pending";

  const actions: { status: Status; label: string }[] = [
    { status: "performing", label: q.setPerforming },
    { status: "next", label: q.setNext },
    { status: "completed", label: q.setCompleted },
    { status: "skipped", label: q.setSkipped },
    { status: "waiting", label: q.setWaiting },
  ];

  return (
    <li
      ref={setNodeRef}
      data-action-scope
      tabIndex={-1}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "board-row rounded-lg border bg-surface p-3 sm:p-4",
        item.queue_status === "performing" ? "is-current border-accent/70 glow" : "border-border",
        isDragging && "relative z-10 border-accent shadow-2xl",
        isPending && "border-dashed border-warning/60",
      )}
    >
      <div className="flex items-start gap-2 sm:gap-3">
        <button
          type="button"
          aria-label={`${q.dragHandle}: ${item.owner_display_name}`}
          disabled={dragDisabled}
          className="flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted hover:bg-surface-2 active:cursor-grabbing disabled:cursor-default disabled:opacity-30 max-sm:-ml-2 max-sm:-mt-1"
          {...attributes}
          {...listeners}
        >
          <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden>
            {[3, 9, 15].flatMap((y) => [<circle key={`a${y}`} cx="4" cy={y} r="1.6" />, <circle key={`b${y}`} cx="10" cy={y} r="1.6" />])}
          </svg>
        </button>
        <span className="board-num w-6 shrink-0 text-center font-mono text-sm leading-10 text-muted max-sm:leading-9">{number ?? (item.queue_status === "performing" ? <span aria-hidden>▶</span> : "")}</span>
        <span className="hidden sm:block">
          <Avatar url={item.avatar_url} name={item.owner_display_name} size={40} />
        </span>
        <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere] max-sm:pt-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-semibold">{item.owner_display_name}</p>
            {item.participants.length > 0 && (
              <span className="text-sm text-muted">
                + {item.participants.map((p) => p.display_name).join(", ")}
              </span>
            )}
            {isPending ? (
              <Badge tone="warning">{t.applicationStatus.pending}</Badge>
            ) : (
              <Badge tone={statusTone[item.queue_status]}>{t.queueStatus[item.queue_status]}</Badge>
            )}
            {item.performance_type !== "solo" && <Badge>{t.performanceType[item.performance_type]}</Badge>}
          </div>
          <p className="text-sm">
            {item.song_title} <span className="text-muted">— {item.artist}</span>
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm max-sm:gap-y-6 max-sm:py-2.5">
            <a href={item.track_url} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-accent hover:underline">
              {q.openTrack} ↗
            </a>
            <a href={`/karaoke/${item.id}`} className="whitespace-nowrap text-accent hover:underline">
              <Icon name="mic" size={14} className="mr-1 inline" />
              {t.karaoke.title}
            </a>
          </div>
          {item.additional_notes && <p className="text-sm italic text-muted">“{item.additional_notes}”</p>}
        </div>
      </div>

      {/* Full width on phones; on wider screens lined up with the text above (handle + number + avatar + gaps) */}
      <div role="group" aria-label={format(q.actionsFor, { name: item.owner_display_name })} className="mt-3 flex flex-wrap gap-1.5 sm:pl-[8.75rem]">
        {isPending ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => onReview("approved")}>
              <Icon name="check" size={14} />
              {t.adminApps.approve}
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => onReview("rejected")}>
              {t.adminApps.reject}
            </Button>
          </>
        ) : (
          actions
            .filter((a) => a.status !== item.queue_status && (!isDone(item) || a.status === "performing" || a.status === "waiting"))
            .map((a) => {
              const button = {
                size: "sm",
                variant: a.status === "performing" && !isDone(item) ? "primary" : "secondary",
              } as const;
              // Anything that changes who is on stage takes a second tap, with the consequence spelled out.
              const effect =
                a.status === "performing"
                  ? performing
                    ? format(q.confirmReplace, { name: item.owner_display_name, current: performing.owner_display_name })
                    : format(q.confirmStage, { name: item.owner_display_name })
                  : item.queue_status === "performing"
                    ? format(q.confirmLeave, { name: item.owner_display_name })
                    : null;
              return effect ? (
                <ConfirmButton
                  key={a.status}
                  {...button}
                  label={a.label}
                  confirmLabel={q.confirmYes}
                  description={effect}
                  cancelLabel={t.common.cancel}
                  disabled={busy}
                  onConfirm={() => onStatus(a.status)}
                />
              ) : (
                <Button key={a.status} {...button} disabled={busy} onClick={() => onStatus(a.status)}>
                  {a.label}
                </Button>
              );
            })
        )}
        <ConfirmButton label={q.remove} confirmLabel={q.removeConfirm} variant="ghost" className="text-danger!" disabled={busy} onConfirm={onRemove} />
      </div>
    </li>
  );
}
