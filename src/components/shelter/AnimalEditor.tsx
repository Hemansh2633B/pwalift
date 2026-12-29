import { useEffect, useMemo, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/toast'
import { speciesLabel } from '@/data/lookup'
import { validateAnimalInput } from '@/lib/animalValidation'
import type { AnimalPatchInput, AnimalWriteInput } from '@/services/dataService'
import type { Animal } from '@/types/domain'
import type { DemoDataService } from '@/services/dataService'

const SPECIES = ['dog', 'cat', 'rabbit'] as const

const inputClass =
  'mt-1 w-full rounded-md border border-line-strong bg-cream-soft px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'

function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
      </label>
      {hint ? <p className="mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
      {children}
    </div>
  )
}

/**
 * Create/edit form for demonstration animals. Writes go through the data
 * service (backend-backed when connected); every record stays explicitly
 * demonstration-only. Photos are not uploaded — new records use the shared
 * placeholder portrait.
 */
export function AnimalEditor({
  open,
  onClose,
  service,
  shelters,
  editing,
}: {
  open: boolean
  onClose: () => void
  service: DemoDataService
  shelters: Array<{ id: string; name: string }>
  /** Animal being edited, or null to create a new record. */
  editing: Animal | null
}) {
  const { showToast } = useToast()
  const draft = useMemo<AnimalWriteInput>(
    () => ({
      name: editing?.name ?? '',
      species: editing?.species ?? 'dog',
      ageMonths: editing?.ageMonths ?? 12,
      needScore: editing?.needScore ?? 55,
      fundabilityDemo: editing?.fundabilityDemo ?? 55,
      shelterId: editing?.shelterId ?? shelters[0]?.id ?? '',
      breedLabel: editing?.breedLabel ?? '',
      bio: editing?.bio ?? '',
    }),
    [editing, shelters],
  )
  const [form, setForm] = useState<AnimalWriteInput>(draft)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(draft)
      setError(null)
      setSubmitting(false)
    }
  }, [open, draft])

  const set = <K extends keyof AnimalWriteInput>(key: K, value: AnimalWriteInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const submit = async () => {
    const invalid = validateAnimalInput(form)
    if (invalid) {
      setError(invalid)
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const result = editing
        ? await service.updateAnimal(editing.id, form as AnimalPatchInput)
        : await service.createAnimal(form)
      if (result.kind === 'invalid') {
        setError(result.reason)
        setSubmitting(false)
        return
      }
      showToast({
        kind: 'success',
        title: editing ? `${form.name.trim()} updated` : `${form.name.trim()} added to the demonstration roster`,
        detail: 'Demonstration record only — never a real animal.',
      })
      setSubmitting(false)
      onClose()
    } catch {
      setSubmitting(false)
      setError('The write could not be completed. Check the connection and try again.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${editing.name}` : 'Add demonstration animal'}
      description="Demonstration record for the ranking engine. Photos stay out of the system — new records use the shared placeholder portrait."
    >
      <form
        className="mt-2 grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Field label="Name" htmlFor="animal-name">
          <input
            id="animal-name"
            value={form.name}
            maxLength={60}
            onChange={(e) => set('name', e.target.value)}
            className={inputClass}
            placeholder="e.g. Maple"
          />
        </Field>
        <Field label="Species" htmlFor="animal-species">
          <select
            id="animal-species"
            value={form.species}
            onChange={(e) => set('species', e.target.value as AnimalWriteInput['species'])}
            className={inputClass}
          >
            {SPECIES.map((s) => (
              <option key={s} value={s}>
                {speciesLabel(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Age (months)" htmlFor="animal-age" hint="0–480; shown as the age label.">
          <input
            id="animal-age"
            type="number"
            min={0}
            max={480}
            value={form.ageMonths}
            onChange={(e) => set('ageMonths', Number(e.target.value))}
            className={inputClass}
          />
        </Field>
        <Field label="Shelter" htmlFor="animal-shelter">
          <select
            id="animal-shelter"
            value={form.shelterId}
            onChange={(e) => set('shelterId', e.target.value)}
            className={inputClass}
          >
            {shelters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Need score" htmlFor="animal-need" hint="0–100 urgency estimate (demonstration value).">
          <input
            id="animal-need"
            type="number"
            min={0}
            max={100}
            value={form.needScore}
            onChange={(e) => set('needScore', Number(e.target.value))}
            className={inputClass}
          />
        </Field>
        <Field label="Fundability (demo)" htmlFor="animal-fund" hint="0–100 engagement proxy — NOT adoptability.">
          <input
            id="animal-fund"
            type="number"
            min={0}
            max={100}
            value={form.fundabilityDemo}
            onChange={(e) => set('fundabilityDemo', Number(e.target.value))}
            className={inputClass}
          />
        </Field>
        <Field label="Breed label (optional)" htmlFor="animal-breed">
          <input
            id="animal-breed"
            value={form.breedLabel ?? ''}
            maxLength={60}
            onChange={(e) => set('breedLabel', e.target.value)}
            className={inputClass}
            placeholder="e.g. Domestic shorthair"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Bio (optional)" htmlFor="animal-bio">
            <textarea
              id="animal-bio"
              rows={3}
              maxLength={400}
              value={form.bio ?? ''}
              onChange={(e) => set('bio', e.target.value)}
              className={`${inputClass} resize-none`}
              placeholder="A short, honest description…"
            />
          </Field>
        </div>

        {error ? (
          <p role="alert" className="sm:col-span-2 rounded-md border border-accent/40 bg-accent-soft px-3 py-2 text-sm text-accent-deep">
            {error}
          </p>
        ) : null}

        <div className="sm:col-span-2 flex flex-col gap-3 sm:flex-row-reverse">
          <Button variant="primary" type="submit" disabled={submitting}>
            {submitting ? 'Saving…' : editing ? 'Save changes' : 'Add animal'}
          </Button>
          <Button variant="secondary" type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  )
}
