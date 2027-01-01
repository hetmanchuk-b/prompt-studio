import { CheckCircle2, Layers, Pencil, Star, Type } from "lucide-react";
import { useState, type MouseEvent, type ButtonHTMLAttributes } from "react";
import { previewUrl } from "../../shared/preview.js";
import type { Card } from "../../shared/card.js";
import type { Category } from "../../shared/category.js";
import type { Messages } from "../messages.js";
import { CategoryIcon } from "./category-form.js";

export function CardTile({
  card,
  category,
  m,
  selected,
  select,
  interaction,
  toggleFavorite,
  pending,
  edit,
}: {
  card: Card;
  category?: Category;
  m: Messages;
  selected: boolean;
  interaction: ButtonHTMLAttributes<HTMLButtonElement>;
  select: (event: MouseEvent<HTMLButtonElement>) => void;
  toggleFavorite: () => void;
  pending: boolean;
  edit: () => void;
}) {
  const starLabel = (card.favorite ? m.favoriteRemove : m.favoriteAdd).replace(
    "{title}",
    () => card.title,
  );
  const editLabel = m.editItem.replace("{title}", () => card.title);
  return (
    <article className="tile" data-selected={selected}>
      <button
        {...interaction}
        className="tile-select"
        aria-label={card.title}
        aria-pressed={selected}
        onClick={select}
        onDoubleClick={edit}
        onKeyDown={(event) => {
          if (event.key === "F2" || event.key === "Enter") {
            event.preventDefault();
            edit();
          }
        }}
      >
        <CardFace card={card} category={category} m={m} />
      </button>
      {selected && (
        <CheckCircle2
          size={16}
          className="selection-check"
          aria-hidden="true"
        />
      )}
      <button
        className="icon-btn tile-star"
        title={starLabel}
        aria-label={starLabel}
        aria-pressed={card.favorite}
        disabled={pending}
        onClick={toggleFavorite}
      >
        <Star size={16} fill={card.favorite ? "currentColor" : "none"} />
      </button>
      <button
        className="icon-btn tile-edit"
        aria-label={editLabel}
        title={editLabel}
        onClick={edit}
      >
        <Pencil size={15} />
      </button>
    </article>
  );
}

export function CardFace({
  card,
  category,
  m,
}: {
  card: Card;
  category?: Category;
  m: Messages;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const id = card.previewId;
  const count = card.parts.filter((part) => part.kind === "tag").length;
  const summary =
    count === 0
      ? m.plainText
      : count === 1
        ? m.oneTag
        : m.tagCount.replace("{count}", String(count));
  return (
    <>
      {id && id !== failed ? (
        <img
          draggable={false}
          className="tile-image"
          loading="lazy"
          alt=""
          src={previewUrl(id, true)}
          onError={() => setFailed(id)}
        />
      ) : (
        <span className="tile-icon">
          {count ? <Layers size={18} /> : <Type size={18} />}
        </span>
      )}
      <span className="tile-name" title={card.title}>
        {card.title}
      </span>
      <span className="tile-content">
        {card.description ||
          card.parts
            .slice(0, 10)
            .map((part, i) =>
              part.kind === "text"
                ? part.text
                : (card.parts[i - 1]?.kind === "tag" ? ", " : "") + part.name,
            )
            .join("")}
      </span>
      <span className="tile-category">
        <CategoryIcon category={category} />
        <span className="truncate">{category?.name ?? m.uncategorized}</span>
        {card.categoryIds.length > 1 && (
          <span>+{card.categoryIds.length - 1}</span>
        )}
      </span>
      <span className="tile-summary">{summary}</span>
    </>
  );
}
