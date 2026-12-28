import { describeInvitation, type ReceivedInvitation as Invitation } from '@/lib/data/invitation';
import { formatDayMonth } from '@/lib/format';
import { ReceivedInvitation } from './received-invitation';

export function ReceivedInvitations({ invitations }: { invitations: Invitation[] }) {
  return invitations.map((invitation) => (
    <ReceivedInvitation
      key={invitation.id}
      id={invitation.id}
      inviterName={invitation.inviter_name || 'Alguém'}
      description={describeInvitation(invitation)}
      expires={formatDayMonth(invitation.expires_at)}
    />
  ));
}
