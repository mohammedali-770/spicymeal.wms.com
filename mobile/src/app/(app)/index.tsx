import { Redirect } from 'expo-router';
import { Loading } from '@/components/ui';
import { useSession } from '@/lib/session';

// Drivers start on their route; everyone else on the applications of their role.
export default function Home() {
  const { user } = useSession();
  if (!user) return <Loading />;
  if (user.role === 'DRIVER') return <Redirect href="/driver" />;
  // Employees mostly clock in and out, so they open on the Clock button.
  if (user.role === 'EMPLOYEE' && user.staff_id) return <Redirect href="/home/clock" />;
  return <Redirect href="/home" />;
}
