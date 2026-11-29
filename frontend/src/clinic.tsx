import { MedicationsPage } from './medications';
import { VisitsPage } from './visits';

/** One page for clinic visits and the medicines taken (#379). */
export function ClinicPage({ today }: { today: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-10">
      <h1>Clinic</h1>
      <VisitsPage today={today} />
      <MedicationsPage />
    </div>
  );
}
