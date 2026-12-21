import { Redirect } from 'expo-router';
import { Loading } from '@/components/ui';
import { useSession } from '@/lib/session';

// Drivers start on their route; everyone else on the applications of their role.
export default function Home() {
  const { user } = useSession();
  if (!user) return <Loading />;
  if (user.role === 'DRIVER') return <Redirect href="/driver" />;
  return <Redirect href="/home" />;
}
