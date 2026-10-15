import { Outlet } from 'react-router';

/** Public area (landing, login). No role requirement. */
export function PublicLayout() {
  return <Outlet />;
}
