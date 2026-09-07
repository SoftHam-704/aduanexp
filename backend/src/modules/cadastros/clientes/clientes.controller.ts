import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'tipo', 'documento', 'razao_social', 'pais_id', 'moeda_padrao_id', 'incoterm_padrao_id',
  'endereco', 'numero', 'bairro', 'cidade', 'uf', 'cep', 'email', 'observacoes', 'ativo',
];

class ClientesController extends BaseController {
  constructor() {
    super(new BaseRepository('clientes', COLS, {
      searchCols: ['razao_social', 'documento'],
      orderBy: 'razao_social',
    }));
  }
}

export const clientesController = new ClientesController();
