import { useLocalSearchParams } from 'expo-router';
import { Profile } from '../../profile';
export default function User() { return <Profile name={useLocalSearchParams<{ name: string }>().name} />; }
