import { IdSchema, type Profile, ProfileSchema, type Screen, type Show, slugify, uniqueId } from "@interactive-displays/core";
import { useId, useMemo, useState } from "react";
import { Dialog } from "../../tools/Dialog.tsx";
import { ScreenThumbnail } from "../../tools/ScreenThumbnail.tsx";
import { buildScreen, TEMPLATE_IDS, TEMPLATES, type TemplateId } from "./templates.ts";
import { useReadyMade } from "./useReadyMade.ts";

const ASPECTS = ProfileSchema.shape.aspect.unwrap().options;

// What the new screen starts as: an empty layout, or a finished screen that comes with the server.
type Start = { template: TemplateId } | { ready: Screen };

// Name, id, section, aspect and a start; each layout and ready-made screen shows as a thumbnail in the show's theme.
export const NewScreenDialog = ({
  theme,
  scale,
  takenIds,
  sections,
  onCreate,
  onClose,
}: {
  theme: Show["theme"];
  scale?: number;
  takenIds: ReadonlySet<string>;
  sections: string[];
  onCreate: (screen: Screen) => Promise<string | undefined>;
  onClose: () => void;
}) => {
  const readyMade = useReadyMade();
  // Until they are typed, name and section come from the chosen ready-made screen.
  const [typedName, setName] = useState<string | undefined>(undefined);
  const [customId, setCustomId] = useState<string | undefined>(undefined);
  const [typedSection, setSection] = useState<string | undefined>(undefined);
  const [start, setStart] = useState<Start>({ template: "sidebar" });
  const [aspect, setAspect] = useState<Profile["aspect"]>("16:9");
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const ready = "ready" in start ? start.ready : undefined;
  const template = "template" in start ? start.template : undefined;
  const name = typedName ?? ready?.name ?? "";
  const section = typedSection ?? ready?.section ?? "";

  const id = customId ?? (name.trim() ? uniqueId(slugify(name), takenIds) : "");
  const idProblem = (() => {
    if (!id) return undefined;
    if (!IdSchema.safeParse(id).success) return "Use lowercase letters, digits, '-' or '_'";
    if (takenIds.has(id)) return "A screen with this id exists";
    return undefined;
  })();
  const sectionId = slugify(section);

  const previews = useMemo(
    () =>
      Object.fromEntries(
        TEMPLATE_IDS.map((each) => [each, buildScreen({ template: each, id: "preview", name: name.trim() || "New screen", aspect })]),
      ),
    [name, aspect],
  );

  const submit = async () => {
    if (!name.trim() || !id || idProblem) return;
    setBusy(true);
    const { section: _section, ...unfiled } = ready ?? buildScreen({ template: template ?? "sidebar", id, name: name.trim(), aspect });
    const problem = await onCreate({ ...unfiled, id, name: name.trim(), ...(sectionId ? { section: sectionId } : {}) });
    setBusy(false);
    if (problem) setError(problem);
  };

  return (
    <Dialog title="New screen" onClose={onClose} wide>
      <form
        className="new-screen"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="new-screen__fields">
          <label className="tool-field">
            <span className="tool-label">Name</span>
            <input className="tool-input" value={name} maxLength={120} required onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="tool-field">
            <label className="tool-label" htmlFor={`${formId}-id`}>
              Id
            </label>
            <input
              id={`${formId}-id`}
              className="tool-input"
              value={id}
              maxLength={64}
              aria-invalid={idProblem ? true : undefined}
              aria-describedby={`${formId}-id-hint`}
              onChange={(event) => setCustomId(event.target.value)}
            />
            <span id={`${formId}-id-hint`} className="tool-field__hint">
              {idProblem ?? "Part of the address; it cannot change later."}
            </span>
          </div>
          <label className="tool-field">
            <span className="tool-label">Section</span>
            <input className="tool-input" list="known-sections" value={section} onChange={(event) => setSection(event.target.value)} />
            <datalist id="known-sections">
              {sections.map((each) => (
                <option key={each} value={each} />
              ))}
            </datalist>
          </label>
          <label className="tool-field">
            <span className="tool-label">Aspect</span>
            <select className="tool-select" value={ready?.profile.aspect ?? aspect} disabled={Boolean(ready)} onChange={(event) => setAspect(event.target.value as Profile["aspect"])}>
              {ASPECTS.map((each) => (
                <option key={each}>{each}</option>
              ))}
            </select>
          </label>
        </div>

        <fieldset className="new-screen__templates">
          <legend className="tool-label">Start from</legend>
          {TEMPLATE_IDS.map((each) => (
            <label key={each} className="template-card" data-selected={template === each}>
              <input type="radio" name="template" value={each} checked={template === each} onChange={() => setStart({ template: each })} />
              {previews[each] ? <ScreenThumbnail screen={previews[each]} theme={theme} scale={scale} /> : null}
              <span className="template-card__label">{TEMPLATES[each].label}</span>
              <span className="template-card__description">{TEMPLATES[each].description}</span>
            </label>
          ))}
        </fieldset>

        {readyMade.length > 0 ? (
          <fieldset className="new-screen__templates new-screen__templates--ready">
            <legend className="tool-label">Or add a finished screen</legend>
            {readyMade.map((each) => (
              <label key={each.id} className="template-card" data-selected={ready?.id === each.id}>
                <input type="radio" name="template" value={`ready:${each.id}`} checked={ready?.id === each.id} onChange={() => setStart({ ready: each })} />
                <ScreenThumbnail screen={each} theme={theme} scale={scale} />
                <span className="template-card__label">{each.name}</span>
              </label>
            ))}
          </fieldset>
        ) : null}

        {error ? <p className="tool-error">{error}</p> : null}
        <footer className="dialog__actions">
          <button type="button" className="tool-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="tool-button tool-button--primary" disabled={!name.trim() || !id || Boolean(idProblem) || busy}>
            Create and edit
          </button>
        </footer>
      </form>
    </Dialog>
  );
};
