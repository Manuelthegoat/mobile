import { useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { useData } from '../../lib/util';
import type { Person } from '../../lib/types';
import { Empty, Page, Wait, Who } from '../../ui';
export default function People() {
  const { list, name = '' } = useLocalSearchParams<{ list: string; name?: string }>(), { data, error, reload } = useData(() => call<Person[]>('people', { username: name, list }), list + name);
  if (!data) return <Wait error={error} retry={reload} />;
  return <Page title={list === 'followers' ? 'Followers' : list === 'blocked' ? 'Blocked people' : 'Following'}>{data.length ? data.map(p => <Who key={p.id} p={p} />) : <Empty text="Nobody here yet." />}</Page>;
}
