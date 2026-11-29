import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { formatDate } from './daily-date';
import { plural } from './lib/format';
import type { Report } from './report-text';

/** The symptom notes of the period, newest first (#380). It lists the person's own words and draws no conclusion. */
export function SymptomNotes({ report }: { report: Report }) {
  const { count, notes } = report.symptoms;
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">Symptoms</CardTitle>
        <CardDescription className="break-keep">
          {count === 0
            ? 'No symptoms noted in this period.'
            : `${plural(count, 'note')} in this period${count > notes.length ? `; the newest ${notes.length} are shown` : ''}.`}
        </CardDescription>
      </CardHeader>
      {notes.length ? (
        <CardContent>
          <ul aria-label="Symptoms in this period" className="flex flex-col gap-2">
            {notes.map(({ date, note }, index) => (
              <li key={`${date}-${index}`} className="flex flex-col">
                <span className="text-caption text-muted-foreground">{formatDate(date)}</span>
                <span className="wrap-anywhere whitespace-pre-wrap">{note}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      ) : null}
    </Card>
  );
}
