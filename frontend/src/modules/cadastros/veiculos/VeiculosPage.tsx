import { CrudPage } from '@/shared/crud/CrudPage';
import { VeiculoModule } from './VeiculoModule';

const mod = new VeiculoModule();

export function VeiculosPage() {
  return <CrudPage module={mod} />;
}
