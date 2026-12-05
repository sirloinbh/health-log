import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { DeleteIcon, EditIcon } from './lib/icons';
import { howText, type Medication, periodText } from './med-text';

export function MedicationCard({
  item,
  onEdit,
  onDelete,
}: {
  item: Medication;
  onEdit: (opener: HTMLElement) => void;
  onDelete: () => Promise<unknown>;
}) {
  const how = howText(item);
  return (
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
          <ConfirmDialog
            title="Delete this medication record?"
            description="This cannot be undone. The linked clinic visit stays."
            onConfirm={onDelete}
            trigger={
              <Button variant="outline" size="sm" aria-label={`Delete ${item.name}`}>
                <DeleteIcon aria-hidden />
                Delete
              </Button>
            }
          />
          <Button
            variant="outline"
            size="sm"
            aria-label={`Edit ${item.name}`}
            onClick={(event) => onEdit(event.currentTarget)}
          >
            <EditIcon aria-hidden />
            Edit
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
