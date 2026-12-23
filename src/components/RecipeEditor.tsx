import { useRef, useState, type FormEvent } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import { moveItem, removeItem, replaceItem } from '../lib/list'
import { displayTitle, type Recipe } from '../lib/recipe'
import {
  emptyForm,
  formIngredients,
  hasChanges,
  ingredientField,
  ingredientLabel,
  markableNames,
  newIngredientRow,
  newStepRow,
  recipeToForm,
  renameIngredient,
  stepField,
  validateForm,
  type RecipeDraft,
  type RecipeForm,
  type RenameStart,
} from '../lib/recipeForm'
import { pasteIngredients, pasteSteps, type PasteIntoResult } from '../lib/pasteInto'
import { insertMark } from '../lib/stepMarks'
import { textareaRows } from '../lib/textareaRows'
import { ConfirmPanel } from './ConfirmPanel'
import { ErrorSummary } from './ErrorSummary'
import { IngredientRows, type IngredientPart } from './IngredientRows'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'
import { PasteRows, type PasteRowsResult } from './PasteRows'
import { PhotoField } from './PhotoField'
import { StepRows } from './StepRows'
import { TextField } from './TextField'

// One editor is shown at a time, so fixed DOM ids are safe (and readable in error links).
const controlId = (field: string) => `edit-${field}`
const SUMMARY_ID = 'edit-errors'
const PROBLEM_ID = 'edit-problem'
const ADD_INGREDIENT_ID = 'edit-add-ingredient'
const ADD_STEP_ID = 'edit-add-step'
const CANCEL_ID = 'edit-cancel'
const CANCEL_QUESTION_ID = 'edit-cancel-question'
const DELETE_ID = 'edit-delete'
const DELETE_QUESTION_ID = 'edit-delete-question'
const DELETE_CHANGED_QUESTION_ID = 'edit-delete-changed-question'
const CHECKS_TITLE_ID = 'edit-checks-title'

const STORAGE_PROBLEM = "Couldn't save to this browser. Its storage may be full or turned off."

type Props = {
  /** The recipe to edit, or null for a new one. */
  recipe: Recipe | null
  /**
   * For a new recipe read from pasted text: the form to start from, and things the reader
   * wasn't sure of, listed at the top.
   */
  draft?: { form: RecipeForm; checks: readonly string[] }
  /** Saves the recipe and leaves the page; returns false if it could not be saved. */
  onSave: (draft: RecipeDraft) => boolean
  /** Leaves the page without saving. */
  onCancel: () => void
  /**
   * Deletes the recipe and leaves the page. 'changed' means another device's version came
   * in while editing, so nothing was deleted; `force` deletes it anyway. Edit page only.
   */
  onDelete?: (force: boolean) => DeleteResult
}

export type DeleteResult = 'deleted' | 'failed' | 'changed'

/** The page for creating or editing a recipe. The form logic lives in lib/recipeForm. */
export function RecipeEditor({ recipe, draft, onSave, onCancel, onDelete }: Props) {
  const [initial] = useState<RecipeForm>(() =>
    recipe ? recipeToForm(recipe) : (draft?.form ?? emptyForm()),
  )
  const [form, setForm] = useState(initial)
  const [saveAttempts, setSaveAttempts] = useState(0)
  const [problem, setProblem] = useState('')
  const [confirming, setConfirming] = useState<'cancel' | 'delete' | 'deleteChanged' | null>(null)
  // Each message gets a new count, so its text is re-added to the status region (and read
  // out) even when it repeats, such as moving the same row twice.
  const [status, setStatus] = useState({ text: '', count: 0 })
  const focusAfterRender = useFocusAfterRender()
  // The ingredient name being edited, and the steps when its field got focus (see
  // renameIngredient), so marks follow the name as it is typed.
  const renameStart = useRef<(RenameStart & { rowId: string }) | null>(null)
  // Each step's selection when its textarea last lost focus, with the text it was in, for
  // inserting marks there. Ignored once the text has changed (say, by a rename).
  const selections = useRef(new Map<string, { start: number; end: number; text: string }>())

  const result = validateForm(form)
  // Errors show only once the user has tried to save, then update as fields are fixed.
  const errors = saveAttempts > 0 && !result.ok ? result.errors : []
  const errorFor = (field: string) => errors.find((error) => error.field === field)?.message
  const ingredients = formIngredients(form)

  function announce(text: string) {
    setStatus((s) => ({ text, count: s.count + 1 }))
  }

  function setField(field: 'title' | 'servings' | 'source' | 'tags' | 'notes', value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function save(event: FormEvent) {
    event.preventDefault()
    setProblem('')
    if (!result.ok) {
      setSaveAttempts((n) => n + 1)
      focusAfterRender(SUMMARY_ID)
      return
    }
    if (!onSave(result.recipe)) {
      setProblem(STORAGE_PROBLEM)
      focusAfterRender(PROBLEM_ID)
    }
  }

  function cancel() {
    if (!hasChanges(initial, form)) {
      onCancel()
      return
    }
    setConfirming('cancel')
    focusAfterRender(CANCEL_QUESTION_ID)
  }

  function closeConfirm(returnFocusTo: string) {
    setConfirming(null)
    focusAfterRender(returnFocusTo)
  }

  function confirmDelete(force: boolean) {
    const result = onDelete?.(force)
    if (result === 'failed') {
      setConfirming(null)
      setProblem(STORAGE_PROBLEM)
      focusAfterRender(PROBLEM_ID)
    } else if (result === 'changed') {
      setConfirming('deleteChanged')
      focusAfterRender(DELETE_CHANGED_QUESTION_ID)
    }
  }

  // Ingredients

  function changeIngredient(index: number, part: IngredientPart, value: string) {
    const row = form.ingredients[index]
    if (part === 'name') {
      const start = renameStart.current?.rowId === row.id ? renameStart.current : null
      setForm((f) => renameIngredient(f, row.id, value, start))
      return
    }
    setForm((f) => ({ ...f, ingredients: replaceItem(f.ingredients, index, { ...row, [part]: value }) }))
  }

  function startRename(index: number) {
    const row = form.ingredients[index]
    renameStart.current = { rowId: row.id, from: row.name, steps: form.steps }
  }

  function moveIngredient(index: number, offset: number) {
    const to = index + offset
    if (to < 0 || to >= form.ingredients.length) return
    setForm((f) => ({ ...f, ingredients: moveItem(f.ingredients, index, offset) }))
    focusAfterRender(controlId(`ingredient-${to}-${offset < 0 ? 'up' : 'down'}`))
    const label = ingredientLabel(form.ingredients[index], to)
    announce(`Moved ${label} to place ${to + 1} of ${form.ingredients.length}.`)
  }

  function removeIngredient(index: number) {
    const left = form.ingredients.length - 1
    setForm((f) => ({ ...f, ingredients: removeItem(f.ingredients, index) }))
    // Focus the row that took its place, else the one above, else the Add button.
    focusAfterRender(
      left > 0 ? controlId(ingredientField(Math.min(index, left - 1), 'amount')) : ADD_INGREDIENT_ID,
    )
    announce(`Removed ${ingredientLabel(form.ingredients[index], index)}.`)
  }

  function addIngredient() {
    const row = newIngredientRow(form.ingredients)
    setForm((f) => ({ ...f, ingredients: [...f.ingredients, row] }))
    focusAfterRender(controlId(ingredientField(form.ingredients.length, 'amount')))
  }

  /** Applies pasted rows to the form and focuses the first one, or returns the error. */
  function applyPaste(result: PasteIntoResult, firstField: (index: number) => string): PasteRowsResult {
    if (!result.ok) return { error: result.error }
    setForm(result.form)
    focusAfterRender(controlId(firstField(result.first)))
    return { message: result.message, checks: result.checks }
  }

  // Steps

  function changeStep(index: number, text: string) {
    const step = form.steps[index]
    setForm((f) => ({ ...f, steps: replaceItem(f.steps, index, { ...step, text }) }))
  }

  function insertIngredient(index: number, name: string) {
    const step = form.steps[index]
    const saved = selections.current.get(step.id)
    const end = step.text.length
    const selection = saved?.text === step.text ? saved : { start: end, end }
    const { text, caret } = insertMark(step.text, selection.start, selection.end, name)
    setForm((f) => ({ ...f, steps: replaceItem(f.steps, index, { ...step, text }) }))
    focusAfterRender(controlId(stepField(index)), caret)
  }

  function moveStep(index: number, offset: number) {
    const to = index + offset
    if (to < 0 || to >= form.steps.length) return
    setForm((f) => ({ ...f, steps: moveItem(f.steps, index, offset) }))
    focusAfterRender(controlId(`step-${to}-${offset < 0 ? 'up' : 'down'}`))
    announce(`Moved step ${index + 1} to place ${to + 1} of ${form.steps.length}.`)
  }

  function removeStep(index: number) {
    const left = form.steps.length - 1
    setForm((f) => ({ ...f, steps: removeItem(f.steps, index) }))
    focusAfterRender(left > 0 ? controlId(stepField(Math.min(index, left - 1))) : ADD_STEP_ID)
    announce(`Removed step ${index + 1}.`)
  }

  function addStep() {
    const step = newStepRow(form.steps)
    setForm((f) => ({ ...f, steps: [...f.steps, step] }))
    focusAfterRender(controlId(stepField(form.steps.length)))
  }

  return (
    <section className="card editor" aria-labelledby={PAGE_HEADING_ID}>
      <PageHeading>
        {recipe ? `Edit ${displayTitle(recipe)}` : draft ? 'Check the pasted recipe' : 'New recipe'}
      </PageHeading>
      <p className="meta">
        {draft ? 'Read from your text. Check it, then save. ' : ''}Only the title is required.
      </p>
      {draft && draft.checks.length > 0 && (
        <section className="checks" aria-labelledby={CHECKS_TITLE_ID}>
          <h3 id={CHECKS_TITLE_ID}>Things to check</h3>
          <ul>
            {draft.checks.map((check, i) => (
              <li key={i}>{check}</li>
            ))}
          </ul>
        </section>
      )}
      {problem && (
        <p id={PROBLEM_ID} className="problem" tabIndex={-1}>
          {problem}
        </p>
      )}
      {errors.length > 0 && <ErrorSummary id={SUMMARY_ID} errors={errors} controlId={controlId} />}

      <form noValidate onSubmit={save}>
        <TextField
          id={controlId('title')}
          label="Title"
          value={form.title}
          onChange={(value) => setField('title', value)}
          error={errorFor('title')}
          autoComplete="off"
        />
        <TextField
          id={controlId('servings')}
          label="Servings"
          value={form.servings}
          onChange={(value) => setField('servings', value)}
          error={errorFor('servings')}
          inputMode="numeric"
          autoComplete="off"
        />
        <TextField
          id={controlId('source')}
          label="Source link"
          value={form.source}
          onChange={(value) => setField('source', value)}
          error={errorFor('source')}
          type="url"
          autoComplete="off"
        />
        <TextField
          id={controlId('tags')}
          label="Tags"
          hint="Separate tags with commas."
          value={form.tags}
          onChange={(value) => setField('tags', value)}
          autoComplete="off"
        />

        <PhotoField
          photo={form.photo}
          recipeTitle={form.title}
          onChange={(photo) => setForm((f) => ({ ...f, photo }))}
        />

        <section aria-labelledby="edit-ingredients-title">
          <h3 id="edit-ingredients-title">Ingredients</h3>
          <IngredientRows
            rows={form.ingredients}
            controlId={controlId}
            errorFor={errorFor}
            onChange={changeIngredient}
            onNameFocus={startRename}
            onNameBlur={() => (renameStart.current = null)}
            onMove={moveIngredient}
            onRemove={removeIngredient}
          />
          <div className="section-tools">
            <button type="button" id={ADD_INGREDIENT_ID} className="small-button" onClick={addIngredient}>
              Add ingredient
            </button>
            <PasteRows
              id="edit-paste-ingredients"
              what="ingredients"
              hint="One ingredient per line."
              onAdd={(text) => applyPaste(pasteIngredients(form, text), (i) => ingredientField(i, 'amount'))}
            />
          </div>
        </section>

        <section aria-labelledby="edit-steps-title">
          <h3 id="edit-steps-title">Steps</h3>
          <p className="hint">
            In a step, <code>{'{flour}'}</code> shows the flour&rsquo;s full amount and{' '}
            <code>{'{flour: 1 cup}'}</code> shows part of it; <code>{'{eggs: 1 egg}'}</code> reads
            &ldquo;1 egg&rdquo;. Type <code>{'{{'}</code> for a plain brace.
          </p>
          <StepRows
            steps={form.steps}
            ingredients={ingredients}
            names={markableNames(form)}
            controlId={controlId}
            onChange={changeStep}
            onSelection={(index, start, end) => {
              const step = form.steps[index]
              selections.current.set(step.id, { start, end, text: step.text })
            }}
            onInsert={insertIngredient}
            onMove={moveStep}
            onRemove={removeStep}
          />
          <div className="section-tools">
            <button type="button" id={ADD_STEP_ID} className="small-button" onClick={addStep}>
              Add step
            </button>
            <PasteRows
              id="edit-paste-steps"
              what="steps"
              hint="One step per line, numbered steps, or paragraphs with a blank line between them."
              onAdd={(text) => applyPaste(pasteSteps(form, text), stepField)}
            />
          </div>
        </section>

        <div className="field">
          <label htmlFor={controlId('notes')}>Notes</label>
          <textarea
            id={controlId('notes')}
            rows={textareaRows(form.notes)}
            value={form.notes}
            onChange={(e) => setField('notes', e.target.value)}
          />
        </div>

        <div className="actions">
          <button type="submit" className="button">
            Save recipe
          </button>
          <button type="button" id={CANCEL_ID} className="button button-secondary" onClick={cancel}>
            Cancel
          </button>
        </div>
        {confirming === 'cancel' && (
          <ConfirmPanel
            id={CANCEL_QUESTION_ID}
            question="Discard your changes?"
            confirmLabel="Discard changes"
            cancelLabel="Keep editing"
            onConfirm={onCancel}
            onCancel={() => closeConfirm(CANCEL_ID)}
          />
        )}
      </form>

      {recipe && onDelete && (
        <div className="delete-area">
          <button
            type="button"
            id={DELETE_ID}
            className="button button-secondary"
            onClick={() => {
              setConfirming('delete')
              focusAfterRender(DELETE_QUESTION_ID)
            }}
          >
            Delete recipe
          </button>
          {confirming === 'delete' && (
            <ConfirmPanel
              id={DELETE_QUESTION_ID}
              question={`Delete “${displayTitle(recipe)}”? This can’t be undone.`}
              confirmLabel="Delete"
              cancelLabel="Keep recipe"
              onConfirm={() => confirmDelete(false)}
              onCancel={() => closeConfirm(DELETE_ID)}
            />
          )}
          {confirming === 'deleteChanged' && (
            <ConfirmPanel
              id={DELETE_CHANGED_QUESTION_ID}
              question={`“${displayTitle(recipe)}” was changed on your other device while you were editing. Delete it anyway, with those changes?`}
              confirmLabel="Delete anyway"
              cancelLabel="Keep recipe"
              onConfirm={() => confirmDelete(true)}
              onCancel={() => closeConfirm(DELETE_ID)}
            />
          )}
        </div>
      )}

      <p role="status" className="visually-hidden">
        <span key={status.count}>{status.text}</span>
      </p>
    </section>
  )
}
