import { CrudPage } from '@/shared/crud/CrudPage';
import { FornecedorModule } from './FornecedorModule';

const mod = new FornecedorModule();

export function FornecedoresPage() {
  return <CrudPage module={mod} />;
}
