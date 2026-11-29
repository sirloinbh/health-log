// Clinic visits as the API sends them (#39, #378).

export type Visit = {
  id: number;
  date: string;
  clinic: string;
  reason: string | null;
  treatment: string | null;
  nextVisitOn: string | null;
};

/** Path every visit write goes under, so the daily card can wait for them (#71). */
export const visitsPath = '/api/visits';

/** The clinic page, in the app's page list and linked from the daily card. */
export const visitsPagePath = '/visits';
