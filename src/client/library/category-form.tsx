import { useState, type FormEvent } from "react";
import {
  Folder,
  Star,
  Moon,
  Sun,
  Leaf,
  User,
  Brush,
  Image,
  Tag,
  Check,
  Ban,
} from "lucide-react";
import type { Category, NewCategory } from "../../shared/category.js";
import type { Messages } from "../messages.js";
import { branchIds } from "./tree.js";

const icons = {
  folder: Folder,
  star: Star,
  moon: Moon,
  sun: Sun,
  leaf: Leaf,
  user: User,
  brush: Brush,
  image: Image,
  tag: Tag,
};
const colors = ["", "#9a82f5", "#629af4", "#33b49d", "#e9a943", "#ed7b94"];
export function CategoryIcon({ category }: { category?: Category }) {
  const key = category?.icon;
  const Icon =
    key && Object.hasOwn(icons, key)
      ? icons[key as keyof typeof icons]
      : Folder;
  return (
    <Icon aria-hidden size={16} color={category?.color ?? "currentColor"} />
  );
}

export function CategoryForm({
  category,
  initialParent,
  categories,
  messages: m,
  onSave,
  onCancel,
}: {
  category?: Category;
  initialParent?: string;
  categories: Category[];
  messages: Messages;
  onSave: (value: NewCategory) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [parent, setParent] = useState(
    category ? (category.parentId ?? "") : (initialParent ?? ""),
  );
  const [icon, setIcon] = useState(category?.icon ?? "folder");
  const [color, setColor] = useState(category?.color ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const blocked = category ? branchIds(categories, category.id) : new Set();
  const iconLabels = [
    m.catFolder,
    m.catStar,
    m.catMoon,
    m.catSun,
    m.catLeaf,
    m.catUser,
    m.catBrush,
    m.catImage,
    m.catTag,
  ];
  const colorLabels = [
    m.colorDefault,
    m.colorViolet,
    m.colorBlue,
    m.colorTeal,
    m.colorGold,
    m.colorRose,
  ];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) return setError(m.catInvalid);
    setSaving(true);
    try {
      await onSave({
        name,
        description: description || (category?.description === "" ? "" : null),
        parentId: parent || null,
        icon: icon === "folder" && category?.icon !== "folder" ? null : icon,
        color: color || null,
      });
    } catch {
      setError(m.catFailed);
      setSaving(false);
    }
  }
  return (
    <form className="editor-form" onSubmit={submit}>
      <div className="form-body">
        <fieldset className="grid min-w-0 gap-4" disabled={saving}>
          <label className="label">
            {m.catName}
            <input
              className="field"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="label">
            {m.catParent}
            <select
              className="field"
              value={parent}
              onChange={(e) => setParent(e.target.value)}
            >
              <option value="">{m.catRoot}</option>
              {categories
                .filter((c) => !blocked.has(c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <fieldset>
            <legend className="label">{m.catIcon}</legend>
            <div className="choices">
              {Object.entries(icons).map(([key, Icon], i) => (
                <button
                  type="button"
                  className="icon-btn"
                  key={key}
                  aria-pressed={icon === key}
                  aria-label={iconLabels[i]}
                  title={iconLabels[i]}
                  onClick={() => setIcon(key)}
                >
                  <Icon size={17} />
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">{m.catColor}</legend>
            <div className="choices">
              {colors.map((value, i) => (
                <button
                  type="button"
                  key={value}
                  className="icon-btn"
                  aria-label={colorLabels[i]}
                  title={colorLabels[i]}
                  aria-pressed={color === value}
                  onClick={() => setColor(value)}
                >
                  {value ? (
                    <span className="swatch" style={{ backgroundColor: value }}>
                      {color === value && <Check size={13} />}
                    </span>
                  ) : (
                    <Ban size={16} />
                  )}
                </button>
              ))}
              <input
                aria-label={m.catColor}
                type="color"
                value={color || "#9a82f5"}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>
          </fieldset>
          <label className="label">
            {m.catDescription}
            <textarea
              className="field"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        </fieldset>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button
          type="button"
          className="btn"
          disabled={saving}
          onClick={onCancel}
        >
          {m.catCancel}
        </button>
        <button className="btn primary" disabled={saving}>
          {m.catSave}
        </button>
      </div>
    </form>
  );
}
