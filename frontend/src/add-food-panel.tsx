import { AdaptivePanel } from './components/adaptive-panel/adaptive-panel';
import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Checkbox } from './components/ui/checkbox';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { NumberInput } from './components/ui/number-input';
import { FoodNameField } from './food-name-field';
import { AddIcon } from './lib/icons';
import type { useAddItem } from './use-add-item';

/**
 * The "Add food" panel of the meal card (#434): a bottom sheet on a phone and a side drawer on a wide screen, with the
 * food box, a servings stepper and an Add button that stays in view. Its own file, so the sheet and drawer code loads
 * apart from the entry chunk.
 */
export function AddFoodPanel({
  form,
  adding,
  open,
  onOpenChange,
}: {
  form: ReturnType<typeof useAddItem>;
  adding: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    suggestions,
    storedFood,
    name,
    setName,
    servings,
    setServings,
    isJunk,
    setIsJunk,
    error,
    field,
    submit,
  } = form;
  return (
    <AdaptivePanel
      title="Add food"
      description="Search the stored foods, or type what you ate."
      open={open}
      onOpenChange={onOpenChange}
      trigger={
        <Button type="button" className="self-start">
          <AddIcon aria-hidden />
          Add food
        </Button>
      }
      footer={
        <BusyButton type="submit" form="meal-add-form" busy={adding}>
          <AddIcon aria-hidden />
          Add
        </BusyButton>
      }
    >
      <form
        id="meal-add-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="flex flex-col gap-4 pb-4"
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="meal-name">What did you eat?</Label>
          <FoodNameField
            id="meal-name"
            ref={field}
            value={name}
            onValueChange={setName}
            suggestions={suggestions}
          />
        </div>
        {name.trim() === '' && suggestions.recentNames.length > 0 ? (
          <ul aria-label="Recent foods" className="flex flex-wrap gap-2">
            {suggestions.recentNames.map((item) => (
              <li key={item}>
                <Button type="button" variant="outline" size="sm" onClick={() => setName(item)}>
                  {item}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-col gap-2">
          <Label htmlFor="meal-amount">Amount</Label>
          <NumberInput
            id="meal-amount"
            label="Amount"
            value={servings}
            onValueChange={setServings}
            step={0.5}
            min={0.5}
            autoComplete="off"
          />
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="meal-junk"
            checked={isJunk}
            disabled={storedFood}
            onCheckedChange={(checked) => setIsJunk(checked === true)}
          />
          <Label htmlFor="meal-junk">
            Junk food{storedFood ? ' (set by the stored food)' : ''}
          </Label>
        </div>
        <Notice notice={error ? { kind: 'error', text: error } : undefined} />
      </form>
    </AdaptivePanel>
  );
}
