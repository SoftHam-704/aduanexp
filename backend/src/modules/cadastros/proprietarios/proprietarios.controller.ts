import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

/**
 * Proprietários de veículo — cadastro PRÓPRIO (27/11/2026, benchmark SimplesCTe; docs/PROPOSTA_PROPRIETARIOS_VEICULO.md).
 * Antes o dono vivia em 11 colunas repetidas em cada veículo (cosmos: 193 donos em 468 cópias, um CNPJ com 8 grafias).
 * Agora: 1 linha por dono (chave = documento sem pontuação, `doc_chave`); o veículo aponta para ele.
 * Leitura pela view `v_proprietarios_veiculo` (rótulo "nome · documento" e nº de veículos).
 */
const COLS = ['documento', 'nome', 'ie', 'rntrc', 'tp_prop', 'uf', 'cidade', 'pais_id', 'endereco', 'ativo'];

class ProprietariosController extends BaseController {
  constructor() {
    super(new BaseRepository('proprietarios_veiculo', COLS, {
      readFrom: 'v_proprietarios_veiculo',
      searchCols: ['nome', 'documento'],
      orderBy: 'nome',
    }));
  }
}

export const proprietariosController = new ProprietariosController();
