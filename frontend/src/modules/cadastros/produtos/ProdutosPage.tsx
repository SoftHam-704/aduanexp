import { CrudPage } from '@/shared/crud/CrudPage';
import { ProdutoModule } from './ProdutoModule';

const mod = new ProdutoModule();

export function ProdutosPage() {
  return <CrudPage module={mod} />;
}
