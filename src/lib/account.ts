import { call, supabase } from './supabase';
import { removeFiles } from './photo';
import { confirm } from './util';
import { toast } from '../ui';

export async function deleteAccount(id: string) {
  if (!(await confirm('Delete your account?', 'Your fits, battles, comments, photos and score are removed for good.', 'Delete account'))) return;
  // Photos first: once the account is gone, nobody has permission to remove them.
  for (;;) {
    const { data, error } = await supabase.storage.from('fits').list(id, { limit: 100 });
    if (error) throw new Error('Your photos could not be removed, so nothing was deleted. Try again.');
    if (!data.length) break;
    const gone = await supabase.storage.from('fits').remove(data.map(f => `${id}/${f.name}`));
    if (gone.error || !gone.data.length) throw new Error('Your photos could not be removed. Try again.');
  }
  await removeFiles(await call<string[]>('withdraw_mine'), 'events'); // event photos they agreed to be in
  await call('delete_me'); await supabase.auth.signOut({ scope: 'local' }); toast('Your account is gone.');
}
