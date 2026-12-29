import { useSession } from '../../lib/session';
import { Profile } from '../../profile';
import { Wait } from '../../ui';
export default function You() {
  const { me, refreshMe } = useSession();
  return me ? <Profile name={me.username} /> : <Wait retry={() => refreshMe().catch(() => {})} />;
}
