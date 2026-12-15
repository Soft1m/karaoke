/** DESIGN PREVIEW SCAFFOLDING — index. Remove before shipping. */
import Link from "next/link";

const pages = ["home", "queue", "stage-window", "mixer", "stage", "karaoke", "application", "votes"];

export default function DesignPreviewIndex() {
  return (
    <ul className="space-y-2">
      {pages.map((p) => (
        <li key={p} className="flex gap-3">
          <span className="w-32">{p}</span>
          {["", "A", "B", "C", "D1", "D2", "E1", "E2", "F"].map((d) => (
            <Link key={d} className="underline" href={`/design-preview/${p}${d ? `?design=${d}` : ""}`}>
              {d || "before"}
            </Link>
          ))}
        </li>
      ))}
    </ul>
  );
}
