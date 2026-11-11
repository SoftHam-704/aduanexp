import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'cnpj', 'tipo', 'inscricao_estadual', 'nome', 'nome_fantasia',
  'endereco', 'numero', 'bairro', 'cidade_id', 'uf', 'cep',
  'telefone', 'telefone2', 'email', 'observacoes', 'ativo', 'marca_padrao',
];

class FornecedoresController extends BaseController {
  constructor() {
    super(new BaseRepository('fornecedores', COLS, {
      searchCols: ['nome', 'cnpj', 'nome_fantasia'],
      orderBy: 'nome',
    }));
  }
}

export const fornecedoresController = new FornecedoresController();
