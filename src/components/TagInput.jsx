import { useState } from "react";

const TagInput = ({ label, values, onChange, placeholder }) => {
  const [draft, setDraft] = useState("");

  const addTags = (raw = draft) => {
    const tags = raw.split(",").map((tag) => tag.trim()).filter(Boolean);
    if (!tags.length) return;
    const seen = new Set(values.map((tag) => tag.toLocaleLowerCase()));
    onChange([...values, ...tags.filter((tag) => {
      const key = tag.toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })]);
    setDraft("");
  };

  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-gray-700">{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              addTags();
            }
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-lg border px-3 py-2"
        />
        <button
          type="button"
          onClick={() => addTags()}
          disabled={!draft.trim()}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50"
        >
          Add
        </button>
      </div>
      {values.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`${label} tags`}>
          {values.map((value, index) => (
            <li key={`${value}-${index}`} className="flex items-center gap-1 rounded-full bg-pink-50 px-3 py-1 text-sm text-pink-800">
              <span>{value}</span>
              <button
                type="button"
                onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))}
                aria-label={`Remove ${value}`}
                className="font-bold text-pink-700 hover:text-pink-950"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default TagInput;
