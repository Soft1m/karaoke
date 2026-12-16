/** DESIGN PREVIEW SCAFFOLDING — index of fake-data screens for the test build. Remove before shipping. */
import Link from "next/link";

const groups: { title: string; pages: [string, string][] }[] = [
  {
    title: "Учасник",
    pages: [
      ["home", "Головна (з подією і чергою)"],
      ["queue", "Черга й оцінювання"],
      ["login", "Вхід"],
      ["application", "Заявка"],
      ["picker", "Пошук пісні"],
      ["votes", "Мої оцінки"],
      ["profile", "Мій профіль"],
      ["public-profile", "Профіль учасника"],
    ],
  },
  {
    title: "Виконавець",
    pages: [
      ["karaoke", "Екран караоке"],
      ["lyrics", "Вставити текст пісні"],
    ],
  },
  {
    title: "Адмінка",
    pages: [
      ["admin/dashboard", "Панель"],
      ["admin/event", "Подія"],
      ["admin/queue", "Черга"],
      ["admin/applications", "Заявки"],
      ["admin/application", "Заявка (адмін)"],
      ["admin/users", "Користувачі"],
      ["admin/user", "Користувач"],
      ["admin/media", "Медіа"],
      ["admin/voting", "Голосування"],
      ["admin/logs", "Журнал"],
      ["stage", "Сцена"],
      ["mixer", "Пульт ведучого"],
      ["admin/output", "Вікно сцени: старт"],
      ["stage-window", "Вікно сцени: ефір"],
    ],
  },
];

export default function DesignPreviewIndex() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Тестові екрани з прикладами даних</h1>
        <p className="text-sm text-muted">
          Ці сторінки показують новий дизайн на вигаданих даних, без входу. Нічого тут не зберігається.
        </p>
      </div>
      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="font-semibold">{g.title}</h2>
          <ul className="grid gap-1 sm:grid-cols-2">
            {g.pages.map(([path, label]) => (
              <li key={path}>
                <Link className="underline" href={`/design-preview/${path}`}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
