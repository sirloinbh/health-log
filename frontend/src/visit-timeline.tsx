import { Pill } from 'lucide-react';
import { Link } from 'react-router';

import { GroupedList, GroupedListGroup } from './components/list/grouped-list';
import { ListItem } from './components/list/list';
import { Timeline, TimelineItem } from './components/list/timeline';
import { SwipeToDelete } from './components/touch-actions/swipe-to-delete';
import { Button } from './components/ui/button';
import { formatDate } from './daily-date';
import { DeleteIcon, EditIcon } from './lib/icons';
import { groupByMonth } from './visit-groups';
import { type Visit, visitsPagePath } from './visit-text';

/**
 * Visits as a timeline under a sticky heading per month (#438). Delete is a button beside Edit (#548), and also sits
 * behind the row for a swipe to the left. It deletes after an undo window, which the page owns.
 */
export function VisitTimeline({
  visits,
  onEdit,
  onDelete,
}: {
  visits: readonly Visit[];
  onEdit: (opener: HTMLElement, visit: Visit) => void;
  onDelete: (visit: Visit) => void;
}) {
  return (
    <GroupedList>
      {groupByMonth(visits).map((group) => (
        <GroupedListGroup
          key={group.month}
          level={3}
          label={group.label}
          count={group.visits.length}
        >
          <ListItem className="items-start py-4">
            <Timeline className="min-w-0 flex-1">
              {group.visits.map((visit) => (
                <TimelineItem
                  key={visit.id}
                  title={<span className="wrap-anywhere">{visit.clinic}</span>}
                  time={formatDate(visit.date)}
                  dateTime={visit.date}
                >
                  <SwipeToDelete
                    itemLabel={`${visit.date} ${visit.clinic}`}
                    onDelete={() => onDelete(visit)}
                    hasOwnDelete
                  >
                    <div className="flex flex-col gap-3 py-1">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                        {visit.nextVisitOn ? (
                          <>
                            <dt>Next appointment</dt>
                            <dd>{formatDate(visit.nextVisitOn)}</dd>
                          </>
                        ) : null}
                        {visit.reason ? (
                          <>
                            <dt>Reason</dt>
                            <dd className="wrap-anywhere">{visit.reason}</dd>
                          </>
                        ) : null}
                        {visit.treatment ? (
                          <>
                            <dt>Treatment</dt>
                            <dd className="wrap-anywhere">{visit.treatment}</dd>
                          </>
                        ) : null}
                      </dl>
                      <div className="flex flex-wrap gap-2">
                        <Button asChild variant="outline" size="sm">
                          {/* Records what was prescribed here, linked to this visit (#40). */}
                          <Link
                            to={`${visitsPagePath}?visit=${visit.id}&date=${visit.date}`}
                            aria-label={`${visit.date} ${visit.clinic} prescribed medication records`}
                          >
                            <Pill aria-hidden />
                            Prescribed medication
                          </Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Edit ${visit.date} ${visit.clinic}`}
                          onClick={(event) => onEdit(event.currentTarget, visit)}
                        >
                          <EditIcon aria-hidden />
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${visit.date} ${visit.clinic}`}
                          onClick={() => onDelete(visit)}
                        >
                          <DeleteIcon aria-hidden />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </SwipeToDelete>
                </TimelineItem>
              ))}
            </Timeline>
          </ListItem>
        </GroupedListGroup>
      ))}
    </GroupedList>
  );
}
