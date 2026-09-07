import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'cnpj', 'inscricao_estadual', 'rntrc', 'nome', 'nome_fantasia',
  'endereco', 'numero', 'bairro', 'cidade_id', 'uf', 'cep',
  'contato', 'email', 'telefone', 'telefone2', 'fax', 'observacoes', 'ativo',
];

class TransportadorasController extends BaseController {
  constructor() {
    super(new BaseRepository('transportadoras', COLS, {
      searchCols: ['nome', 'cnpj', 'nome_fantasia'],
      orderBy: 'nome',
    }));
  }
}

export const transportadorasController = new TransportadorasController();
