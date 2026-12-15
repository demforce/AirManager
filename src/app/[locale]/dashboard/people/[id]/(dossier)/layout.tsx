import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { formatDateOnly, formatMinutes } from '@/lib/time';
import { hasPermission } from '@/server/auth/rbac';
import type { ExpiryListItem } from '@/server/services/expiries.service';
import { buildPilotEditorLabels, buildPilotEditorToastLabels } from '../../../pilots/pilot-editor-labels';
import type { PilotRow } from '../../../pilots/pilots-console';
import { EditPersonButton } from '../edit-person-button';
import { DossierReference } from '../dossier-reference';
import { getDossier } from '../dossier-read';

const PLACEHOLDER_SECTIONS = ['upcomingBookings'] as const;

function roleBadges(
  profiles: { pilot: boolean; student: boolean; instructor: boolean },
  labels: { pilot: string; student: string; instructor: string },
): Array<{ key: string; label: string; tone: BadgeTone }> {
  const badges: Array<{ key: string; label: string; tone: BadgeTone }> = [];
  if (profiles.pilot) badges.push({ key: 'pilot', label: labels.pilot, tone: 'info' });
  if (profiles.student) badges.push({ key: 'student', label: labels.student, tone: 'ok' });
  if (profiles.instructor) badges.push({ key: 'instructor', label: labels.instructor, tone: 'warn' });
  return badges;
}

function expiryStatusTone(status: ExpiryListItem['status']): BadgeTone {
  if (status === 'expired') return 'bad';
  if (status === 'expiring') return 'warn';
  return 'ok';
}

export default async function PersonLayout({ params, children }: { params: Promise<{ locale: string; id: string }>; children: ReactNode }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { actor, person, personUser, expiries, recentFlights, showRecentFlights, scope, version } = await getDossier(locale, id);
  const canManagePeople = hasPermission(actor, 'people.manage');
  const canManageUsers = hasPermission(actor, 'users.manage');
  const canManageFlights = hasPermission(actor, 'flights.manage');
  const displayLocale = locale === 'en' ? 'en' : 'it';
  const [t, tPeople, tExpiries, tPilots, tUsers] = await Promise.all([
    getTranslations('PersonDetailPage'), getTranslations('PeoplePage'), getTranslations('ExpiriesPanel'),
    getTranslations('PilotsPage'), getTranslations('UsersPage'),
  ]);

  const personalDataRows: Array<{ label: string; value: string }> = [
    { label: t('personalData.firstName'), value: person.firstName },
    { label: t('personalData.lastName'), value: person.lastName },
    { label: t('personalData.email'), value: person.email ?? t('personalData.noValue') },
    { label: t('personalData.phone'), value: person.phone ?? t('personalData.noValue') },
    { label: t('personalData.address'), value: person.address ?? t('personalData.noValue') },
  ];

  const roles = roleBadges(person.profiles, {
    pilot: tPeople('profilesPanel.pilot.title'),
    student: tPeople('profilesPanel.student.title'),
    instructor: tPeople('profilesPanel.instructor.title'),
  });

  // The `PilotRow` the embedded `PilotEditor` needs (R-13.3-c). `balanceCents`/
  // `lastFlightDate` are structurally required by the shared type but never
  // read inside the editor (only `pilots-console.tsx`'s OWN table row uses
  // them) — inert placeholders here, not a second source of truth.
  const personRow: PilotRow = {
    id: person.id,
    firstName: person.firstName,
    lastName: person.lastName,
    email: person.email,
    phone: person.phone,
    address: person.address,
    archivedAt: person.archivedAt ? person.archivedAt.toISOString() : null,
    profiles: person.profiles,
    balanceCents: 0,
    lastFlightDate: null,
    user: personUser,
  };

  return (
    <DossierReference scope={scope} version={version} before={<>
      <div className="page-head">
        <div className="page-title-block">
          <h1>
            {person.lastName} {person.firstName}
          </h1>
          <div className="sub">
            {roles.map((role) => (
              <Badge key={role.key} tone={role.tone}>
                {role.label}
              </Badge>
            ))}
            {person.archivedAt ? <Badge dot>{t('personalData.archivedBadge')}</Badge> : null}
          </div>
        </div>
        {/* Story 15.5 (AC 12): the same class the home's header actions use
            (R-15.3-d) — identical `display:flex; gap:8px` above 640px, full-width
            rows under it. Its rule is `> .btn`, a DIRECT child, so it cannot
            reach the `SlideOver` that `EditPersonButton` mounts as its sibling
            (review 15.3 F1). */}
        <div className="home-head-actions">
          {canManagePeople ? (
            <EditPersonButton
              person={personRow}
              canManageUsers={canManageUsers}
              locale={displayLocale}
              editLabel={tPeople('actions.edit')}
              labels={buildPilotEditorLabels(tPilots, tPeople, tUsers)}
              toastLabels={buildPilotEditorToastLabels(tPilots)}
            />
          ) : null}
          <Link href={hasPermission(actor, 'people.read') ? '/dashboard/pilots' : '/dashboard'} locale={locale as AppLocale} className="btn">
            {hasPermission(actor, 'people.read') ? t('backToList') : t('backToDashboard')}
          </Link>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2 className="card-title">{t('personalData.heading')}</h2>
        </div>
        {/* `person-identity` is the anchor of the phone wrap rule (review 15.5
            F5): `.info-row` is a shared class, so the selector must not be a
            descendant one. */}
        <div className="card-body person-identity">
          {personalDataRows.map((row) => (
            <div className="info-row" key={row.label}>
              <span className="k">{row.label}</span>
              <span className="v">{row.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2 className="card-title">{tPeople('profilesPanel.heading')}</h2>
        </div>
        <div className="card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <ProfileSummaryCard
            testId="profile-section-pilot"
            title={tPeople('profilesPanel.pilot.title')}
            profile={person.pilotProfile}
            fact={person.pilotProfile ? `${tPeople('profilesPanel.pilot.licenseNumber')}: ${person.pilotProfile.licenseNumber} · ${tPeople('profilesPanel.pilot.licenseType')}: ${person.pilotProfile.licenseType}` : null}
            labels={{ active: tPeople('profilesPanel.status.active'), inactive: tPeople('profilesPanel.status.inactive'), notActivated: tPeople('profilesPanel.status.notActivated') }}
          />
          <ProfileSummaryCard
            testId="profile-section-student"
            title={tPeople('profilesPanel.student.title')}
            profile={person.studentProfile}
            fact={person.studentProfile ? `${tPeople('profilesPanel.student.courseStartDate')}: ${formatDateOnly(person.studentProfile.courseStartDate, displayLocale)}` : null}
            labels={{ active: tPeople('profilesPanel.status.active'), inactive: tPeople('profilesPanel.status.inactive'), notActivated: tPeople('profilesPanel.status.notActivated') }}
          />
          <ProfileSummaryCard
            testId="profile-section-instructor"
            title={tPeople('profilesPanel.instructor.title')}
            profile={person.instructorProfile}
            fact={null}
            labels={{ active: tPeople('profilesPanel.status.active'), inactive: tPeople('profilesPanel.status.inactive'), notActivated: tPeople('profilesPanel.status.notActivated') }}
          />
        </div>
      </div>

      {/* Story 15.5 (AC 12): the four-column table becomes a stacked row at
          <=640px through `.person-expiries` — a CSS restyle of the SAME nodes,
          not a second mobile tree. A duplicate would put every type name, date
          and status twice in the DOM, and `person-detail.spec.ts:217` /
          `expiry-registration.spec.ts` match this page's text page-level. The
          per-row `gridTemplateColumns` moved off the inline style for the same
          reason `.registry-search` did: a media query cannot override one. */}
      <div className="card person-expiries">
        <div className="card-head">
          <h2 className="card-title">{tExpiries('heading')}</h2>
        </div>
        <div className="card-body">
          {expiries.length === 0 ? (
            <p className="fld-label" style={{ textTransform: 'none' }}>
              {tExpiries('empty')}
            </p>
          ) : (
            <div className="students">
              <div className="student-row header">
                <div>{tExpiries('table.type')}</div>
                <div>{tExpiries('table.expiresAt')}</div>
                <div>{tExpiries('table.statusHeader')}</div>
                <div>{tExpiries('table.notes')}</div>
              </div>
              {expiries.map((expiry) => (
                <div key={expiry.id} className="student-row" data-testid="person-expiry-row">
                  <div>{expiry.typeName}</div>
                  <div className="mono">{formatDateOnly(expiry.expiresAt, displayLocale)}</div>
                  <div>
                    <Badge tone={expiryStatusTone(expiry.status)}>{tExpiries(`table.status.${expiry.status}`)}</Badge>
                  </div>
                  <div style={{ color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {expiry.notes ?? tExpiries('table.noNotes')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>} after={<>
      {/* Story 2.3, AC 1: structural placeholders — epics 4-7 replace the
          content, never this layout. Story 11.2 turns "recentFlights" into
          the real panel below (still the SAME grid cell, same heading).
          Story 15.5 (AC 12): the two fixed tracks became a class so the phone
          gets ONE column — at 375px they measured 151.5px each, i.e. two cards
          too narrow to read anything in. */}
      <div className="person-bottom-grid">
        {showRecentFlights ? (
          <div className="card" data-testid="recent-flights-panel">
            <div className="card-head">
              <h2 className="card-title">{t('recentFlightsPanel.heading')}</h2>
              <div className="spacer" />
              <Link
                href={canManageFlights ? { pathname: '/dashboard/logbook', query: { personId: person.id } } : '/dashboard/logbook'}
                locale={locale as AppLocale}
                data-testid="recent-flights-view-all"
                className="card-sub recent-flights-view-all"
                style={{ textDecoration: 'underline' }}
              >
                {t('recentFlightsPanel.viewAll')}
              </Link>
            </div>
            <div className="card-body">
              {recentFlights.length === 0 ? (
                <p className="fld-label" style={{ textTransform: 'none' }}>
                  {t('recentFlightsPanel.empty')}
                </p>
              ) : (
                recentFlights.map((flight) => (
                  <div
                    key={flight.id}
                    data-testid="recent-flight-row"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderTop: '1px solid var(--border)', fontSize: 12.5 }}
                  >
                    <div>
                      <div>
                        {flight.departureAirfield && flight.arrivalAirfield ? `${flight.departureAirfield} → ${flight.arrivalAirfield}` : t('personalData.noValue')}
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                        {formatDateOnly(flight.flightDate, displayLocale)} · {formatMinutes(flight.minutes)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="card">
            <div className="card-head">
              <h2 className="card-title">{t('recentFlightsPanel.heading')}</h2>
            </div>
            <div className="card-body">
              <p className="fld-label" style={{ textTransform: 'none' }}>
                {t('placeholders.comingSoon')}
              </p>
            </div>
          </div>
        )}
        {PLACEHOLDER_SECTIONS.map((section) => (
          <div className="card" key={section}>
            <div className="card-head">
              <h2 className="card-title">{t(`placeholders.${section}`)}</h2>
            </div>
            <div className="card-body">
              <p className="fld-label" style={{ textTransform: 'none' }}>
                {t('placeholders.comingSoon')}
              </p>
            </div>
          </div>
        ))}
      </div>
    </>}>
      {children}
    </DossierReference>
  );
}

type SummaryProfile = { deactivatedAt: Date | null } | null;

function profileStatusLabel(profile: SummaryProfile, labels: { active: string; inactive: string; notActivated: string }): string {
  if (!profile) return labels.notActivated;
  return profile.deactivatedAt ? labels.inactive : labels.active;
}

function profileStatusTone(profile: SummaryProfile): BadgeTone {
  if (!profile) return '';
  return profile.deactivatedAt ? 'warn' : 'ok';
}

/** Read-only profile mini-card (story 13.3, AC 1) — activate/edit/deactivate all moved into the `PilotEditor` slide-over's own "Profili" section (R-13.3-c). */
function ProfileSummaryCard({
  testId,
  title,
  profile,
  fact,
  labels,
}: {
  testId: string;
  title: string;
  profile: SummaryProfile;
  fact: string | null;
  labels: { active: string; inactive: string; notActivated: string };
}) {
  return (
    <div data-testid={testId} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{title}</span>
        <Badge tone={profileStatusTone(profile)} dot>
          {profileStatusLabel(profile, labels)}
        </Badge>
      </div>
      {fact ? (
        <p className="fld-label person-profile-fact" style={{ textTransform: 'none', marginTop: 8 }}>
          {fact}
        </p>
      ) : null}
    </div>
  );
}
