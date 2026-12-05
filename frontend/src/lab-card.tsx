import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { type LabResult, rangeStatus, rangeText, valueText } from './lab-text';
import { DeleteIcon, EditIcon } from './lib/icons';

const statusText = { low: 'Below range', normal: 'In range', high: 'Above range' } as const;

export function LabCard({
  item,
  onEdit,
  onDelete,
}: {
  item: LabResult;
  onEdit: (opener: HTMLElement) => void;
  onDelete: () => Promise<unknown>;
}) {
  const range = rangeText(item);
  const status = rangeStatus(item);
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h3" className="wrap-anywhere">
          {item.name}
        </CardTitle>
        <p className="text-body-sm text-muted-foreground">{item.date}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-body-sm">
        <p className="wrap-anywhere">
          <strong>{valueText(item)}</strong>
          {status ? <span className="ml-2 text-muted-foreground">{statusText[status]}</span> : null}
        </p>
        {range ? <p className="text-muted-foreground">{range}</p> : null}
        {item.visit ? (
          <p className="wrap-anywhere text-muted-foreground">
            {item.visit.date} {item.visit.clinic}
          </p>
        ) : null}
        {item.note ? <p className="wrap-anywhere whitespace-pre-line">{item.note}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <ConfirmDialog
            title="Delete this test result?"
            description="This cannot be undone. The linked clinic visit stays."
            onConfirm={onDelete}
            trigger={
              <Button variant="outline" size="sm" aria-label={`Delete ${item.name} ${item.date}`}>
                <DeleteIcon aria-hidden />
                Delete
              </Button>
            }
          />
          <Button
            variant="outline"
            size="sm"
            aria-label={`Edit ${item.name} ${item.date}`}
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
