import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'fornecedor_id', 'codigo_fabrica', 'codigo_barras', 'nome', 'descricao', 'marca',
  'ncm', 'cest', 'unidade', 'unidade_tributavel', 'origem',
  'peso_bruto', 'peso_liquido', 'preco_venda', 'preco_venda2', 'margem', 'ativo',
];

class ProdutosController extends BaseController {
  constructor() {
    super(new BaseRepository('produtos', COLS, {
      searchCols: ['nome', 'codigo_fabrica', 'codigo_barras', 'ncm'],
      orderBy: 'nome',
    }));
  }
}

export const produtosController = new ProdutosController();
