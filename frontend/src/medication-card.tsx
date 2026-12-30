import { SwipeToDelete } from './components/touch-actions/swipe-to-delete';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { DeleteIcon, EditIcon } from './lib/icons';
import { howText, type Medication, periodText } from './med-text';

export function MedicationCard({
  item,
  onEdit,
  onDelete,
}: {
  item: Medication;
  onEdit: (opener: HTMLElement) => void;
  onDelete: () => void;
}) {
  const how = howText(item);
  return (
    <SwipeToDelete itemLabel={item.name} onDelete={onDelete} hasOwnDelete className="rounded-xl">
      <Card>
        <CardHeader>
          <CardTitle asHeading="h3" className="wrap-anywhere">
            {item.name}
          </CardTitle>
          <p className="text-body-sm text-muted-foreground">{periodText(item)}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-body-sm">
          {how ? <p className="wrap-anywhere">{how}</p> : null}
          {item.visit ? (
            <p className="wrap-anywhere text-muted-foreground">
              {item.visit.date} {item.visit.clinic} prescription
            </p>
          ) : null}
          {item.note ? <p className="wrap-anywhere whitespace-pre-line">{item.note}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-label={`Edit ${item.name}`}
              onClick={(event) => onEdit(event.currentTarget)}
            >
              <EditIcon aria-hidden />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Delete ${item.name}`}
              onClick={onDelete}
            >
              <DeleteIcon aria-hidden />
              Delete
            </Button>
          </div>
        </CardContent>
      </Card>
    </SwipeToDelete>
  );
}
