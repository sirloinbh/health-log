import { SearchTermHighlight } from './components/search-assist/search-term-highlight';
import { Combobox } from './components/ui/combobox';
import type { useFoodSuggestions } from './use-food-suggestions';

/**
 * The food name box with suggestions (#434), with the typed words marked in each suggestion (#492). Typing a name nothing matches is fine: it is added as typed, and the hint
 * under the box says so.
 */
export function FoodNameField({
  id,
  value,
  onValueChange,
  suggestions,
  ref,
}: {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  suggestions: ReturnType<typeof useFoodSuggestions>;
  ref?: React.Ref<HTMLInputElement>;
}) {
  return (
    <Combobox
      id={id}
      ref={ref}
      value={value}
      onValueChange={onValueChange}
      maxLength={100}
      options={suggestions.groups}
      listLabel="Food suggestions"
      renderOption={(option, { query }) => <SearchTermHighlight text={option} query={query} />}
      emptyMessage={
        suggestions.searching
          ? 'Searching stored foods…'
          : 'No stored food matches. It is added as typed.'
      }
    />
  );
}
