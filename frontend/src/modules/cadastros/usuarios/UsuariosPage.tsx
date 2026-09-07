import { CrudPage } from '@/shared/crud/CrudPage';
import { UsuarioModule } from './UsuarioModule';

const mod = new UsuarioModule();

export function UsuariosPage() {
  return <CrudPage module={mod} />;
}
