import { useSearchParams } from 'react-router';

import { SegmentedControl } from './components/ui/segmented-control';
import { MedicationsPage } from './medications';
import { VisitsPage } from './visits';

type View = 'visits' | 'medications';

const views = [
  { value: 'visits', label: 'Visits' },
  { value: 'medications', label: 'Medications' },
] as const;

/** `?view=medications` shows the medicines. A visit's `?visit=` link (#40) opens them too. */
const clinicView = (params: URLSearchParams): View =>
  params.get('view') === 'medications' || params.has('visit') ? 'medications' : 'visits';

/** One page for clinic visits and the medicines taken (#379), one list at a time (#438). */
export function ClinicPage({ today }: { today: string | null | undefined }) {
  const [params, setParams] = useSearchParams();
  const view = clinicView(params);
  return (
    <div className="flex flex-col gap-6">
      <h1>Clinic</h1>
      <SegmentedControl
        label="Clinic view"
        options={views}
        value={view}
        onValueChange={(next) =>
          setParams((current) => {
            const search = new URLSearchParams(current);
            if (next === 'visits') search.delete('view');
            else search.set('view', next);
            return search;
          })
        }
      />
      {view === 'visits' ? <VisitsPage today={today} /> : <MedicationsPage />}
    </div>
  );
}
