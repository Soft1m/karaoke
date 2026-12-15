/**
 * DESIGN PREVIEW SCAFFOLDING — static fake data for screenshots. Not used by real pages.
 * Remove src/app/design-preview/ before shipping.
 */
import type { Tables } from "@/lib/supabase/database.types";
import type { QueueItem } from "@/lib/data/queue";
import type { LyricLine } from "@/lib/domain/lyrics";

export const ME = "00000000-0000-4000-8000-000000000009";

export const fakeEvent: Tables<"events"> = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Голос Лумобота 2026",
  description: "Місяць караоке нашої спільноти. Подавайте пісню, співайте наживо в Discord і оцінюйте виступи друзів.",
  status: "live",
  starts_at: "2026-12-12T19:00:00+02:00",
  registration_start: null,
  registration_end: null,
  results_finalized_at: null,
  voting_open: true,
  rating_min: 1,
  rating_max: 10,
  auto_approve: true,
  cover_url: null,
  is_public: true,
  max_performances: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};

let n = 100;
const item = (
  owner: string,
  song: string,
  artist: string,
  status: QueueItem["queue_status"],
  ownerId: string | null = null,
): QueueItem => ({
  id: `00000000-0000-4000-8000-000000000${n++}`,
  song_title: song,
  artist,
  performance_type: "solo",
  queue_status: status,
  queue_position: n,
  owner_user_id: ownerId ?? `00000000-0000-4000-8000-0000000${n}0`,
  owner_display_name: owner,
  avatar_url: null,
  participants: [],
});

export const fakeQueue: QueueItem[] = [
  item("Оксана_Шум", "Зорі над Дніпром", "Лумо-бенд", "performing"),
  item("DJ Kavun", "Stumblin' In", "Suzi Quatro & Chris Norman", "next"),
  item("Марко Солов'їний", "Шось на вечір", "Lumo Trio", "waiting"),
  item("lisova_pisnia", "Наодинці", "Ніч у місті", "waiting", ME),
  item("Тарас Бас", "Dancing Queen", "ABBA", "waiting"),
  item("Яна Ямка", "Сонце в кишені", "Бджілки", "waiting"),
  item("vovchyk", "Bohemian Rhapsody", "Queen", "waiting"),
  item("Ірина Ля", "Ми вдома", "Півтори зірки", "completed"),
  item("Богдан Б.", "Take On Me", "a-ha", "completed"),
  item("kotyk_2000", "Тиха вода", "Без назви", "skipped"),
];

export const fakeMyVotes: Record<string, number> = { [fakeQueue[7].id]: 8 };

/** Original placeholder lyrics (not from any real song). */
const text = [
  "Тиха ніч над містом, світло у вікні",
  "Хтось вмикає пісню — і співає мені",
  "Ми з тобою в чаті, тисяча сердець",
  "Кожен голос чути, кожен — молодець",
  "Приспів! Голосніше, до самих зірок",
  "Лумобот рахує кожен наш крок",
  "Ще один куплет — і знову до мікрофона",
];
export const fakeLines: LyricLine[] = text.map((t, i) => ({
  text: t,
  startMs: 5000 + i * 3000,
  endMs: 5000 + (i + 1) * 3000,
  words: [],
}));
/** Freezes playback inside line #3 so the per-word fill is visible. */
export const FROZEN_MS = 5000 + 2 * 3000 + 1700;
