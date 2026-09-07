import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'tipo', 'cpf_cnpj', 'inscricao_estadual', 'nome', 'nome_fantasia',
  'endereco', 'numero', 'bairro', 'cidade_id', 'uf', 'cep',
  'telefone', 'celular', 'email', 'percentual_acrescimo', 'observacoes', 'ativo',
];

class ClientesLocaisController extends BaseController {
  constructor() {
    super(new BaseRepository('clientes_locais', COLS, {
      searchCols: ['nome', 'cpf_cnpj', 'nome_fantasia'],
      orderBy: 'nome',
    }));
  }
}

export const clientesLocaisController = new ClientesLocaisController();
