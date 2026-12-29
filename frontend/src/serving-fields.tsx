import { Checkbox } from './components/ui/checkbox';
import { Label } from './components/ui/label';
import { NumberInput } from './components/ui/number-input';

/** The amount stepper and the junk food box, the same when an item is added and when it is changed (#545). */
export function ServingFields({
  id,
  servings,
  setServings,
  isJunk,
  setIsJunk,
  storedFood = false,
}: {
  /** Starts the ids of the fields, so several forms can be open at once. */
  id: string;
  servings: string;
  setServings: (value: string) => void;
  isJunk: boolean;
  setIsJunk: (value: boolean) => void;
  /** Whether a stored food decides the mark. */
  storedFood?: boolean;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-amount`}>Amount</Label>
        <NumberInput
          id={`${id}-amount`}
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
          id={`${id}-junk`}
          checked={isJunk}
          disabled={storedFood}
          onCheckedChange={(checked) => setIsJunk(checked === true)}
        />
        <Label htmlFor={`${id}-junk`}>
          Junk food{storedFood ? ' (set by the stored food)' : ''}
        </Label>
      </div>
    </>
  );
}
