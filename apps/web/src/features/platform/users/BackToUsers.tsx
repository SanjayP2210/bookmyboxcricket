import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

export function BackToUsers() {
  return (
    <Link to="/platform/users" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden="true" />
      All users
    </Link>
  );
}
