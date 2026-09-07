import { CrudPage } from '@/shared/crud/CrudPage';
import { MotoristaModule } from './MotoristaModule';

const mod = new MotoristaModule();

export function MotoristasPage() {
  return <CrudPage module={mod} />;
}
