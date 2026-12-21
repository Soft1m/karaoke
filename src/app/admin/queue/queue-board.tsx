"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Avatar, Badge, Button, Icon, Input, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { AdminQueueItem } from "@/lib/data/queue";
import type { Enums } from "@/lib/supabase/database.types";
import { advanceAction, removeAction, reorderAction, reviewAction, setStatusAction } from "./actions";

type Status = Enums<"queue_status">;
const statusTone = { waiting: "neutral", next: "violet", performing: "accent", completed: "success", skipped: "warning" } as const;

export function QueueBoard({ eventId, items, t }: { eventId: string; items: AdminQueueItem[]; t: Dictionary }) {
  const q = t.adminQueue;
  const [order, setOrder] = useState(items);
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  // Server is the source of truth: realtime refreshes replace local state.
  useEffect(() => setOrder(items), [items]);

  const run = (fn: () => Promise<{ ok: boolean }>, onFail?: () => void) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false }));
      setError(!r.ok);
      if (!r.ok) onFail?.();
    });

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

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = order.findIndex((i) => i.id === active.id);
    const to = order.findIndex((i) => i.id === over.id);
    const next = arrayMove(order, from, to);
    setOrder(next); // optimistic
    run(
      () => reorderAction(eventId, next.map((i) => i.id)),
      () => setOrder(items), // rejected by the server: show the real order again
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-lg border border-accent/40 bg-surface/90 p-4 sm:flex-row sm:items-center">
        <Button size="lg" onClick={() => run(() => advanceAction(eventId))} disabled={pending} className="sm:w-auto">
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
        <p className="text-sm text-muted">{q.dragHint}</p>
      </div>
      {pendingCount > 0 && <p className="text-sm text-warning">{q.pendingCount.replace("{n}", String(pendingCount))}</p>}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {q.error}
        </p>
      )}

      {order.length === 0 ? (
        <p className="rounded-lg border border-border p-6 text-center text-muted">{q.empty}</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={filtered.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ol className={cn("space-y-2", pending && "opacity-80")}>
              {filtered.map((item, idx) => (
                <Row
                  key={item.id}
                  item={item}
                  index={order.indexOf(item) + 1 || idx + 1}
                  dragDisabled={!!search.trim()}
                  t={t}
                  busy={pending}
                  onStatus={(s) => run(() => setStatusAction(item.id, s))}
                  onRemove={() => run(() => removeAction(item.id))}
                  onReview={(d) => run(() => reviewAction(item.id, d))}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}

function Row({
  item,
  index,
  dragDisabled,
  t,
  busy,
  onStatus,
  onRemove,
  onReview,
}: {
  item: AdminQueueItem;
  index: number;
  dragDisabled: boolean;
  t: Dictionary;
  busy: boolean;
  onStatus: (s: Status) => void;
  onRemove: () => void;
  onReview: (d: "approved" | "rejected") => void;
}) {
  const q = t.adminQueue;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: dragDisabled });
  const [confirmRemove, setConfirmRemove] = useState(false);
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
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "board-row rounded-lg border bg-surface p-3 sm:p-4",
        item.queue_status === "performing" ? "is-current border-accent/70 glow" : "border-border",
        isDragging && "relative z-10 border-accent shadow-2xl",
        isPending && "border-dashed border-warning/60",
      )}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-label={`${q.dragHandle}: ${item.owner_display_name}`}
          disabled={dragDisabled}
          className="mt-1 flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted hover:bg-surface-2 active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
          {...attributes}
          {...listeners}
        >
          <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden>
            {[3, 9, 15].flatMap((y) => [<circle key={`a${y}`} cx="4" cy={y} r="1.6" />, <circle key={`b${y}`} cx="10" cy={y} r="1.6" />])}
          </svg>
        </button>
        <span className="board-num mt-2 w-6 shrink-0 text-center font-mono text-sm text-muted">{index}</span>
        <Avatar url={item.avatar_url} name={item.owner_display_name} size={40} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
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
            {item.song_title} <span className="text-muted">— {item.artist}</span>{" "}
            <a href={item.track_url} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-accent hover:underline">
              {q.openTrack} ↗
            </a>{" "}
            <a href={`/karaoke/${item.id}`} className="whitespace-nowrap text-accent-3 hover:underline">
              <Icon name="mic" size={14} className="mr-1 inline" />
              {t.karaoke.title}
            </a>
          </p>
          {item.additional_notes && <p className="text-sm italic text-muted">“{item.additional_notes}”</p>}

          <div className="flex flex-wrap gap-1.5 pt-1">
            {isPending ? (
              <>
                <Button size="sm" disabled={busy} onClick={() => onReview("approved")}>
                  <Icon name="check" size={14} />
                  {t.applicationStatus.approved}
                </Button>
                <Button size="sm" variant="danger" disabled={busy} onClick={() => onReview("rejected")}>
                  {t.applicationStatus.rejected}
                </Button>
              </>
            ) : (
              actions
                .filter((a) => a.status !== item.queue_status)
                .map((a) => (
                  <Button
                    key={a.status}
                    size="sm"
                    variant={a.status === "performing" ? "primary" : "secondary"}
                    disabled={busy}
                    onClick={() => onStatus(a.status)}
                  >
                    {a.label}
                  </Button>
                ))
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              className="text-danger hover:text-danger"
              onBlur={() => setConfirmRemove(false)}
              onClick={() => (confirmRemove ? onRemove() : setConfirmRemove(true))}
            >
              {confirmRemove ? q.removeConfirm : q.remove}
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}
