import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  // `rg_cedula`: RG (Brasil) ou Cédula de Identidad (Paraguai) — campo 36 do MIC.
  // Coluna fora desta lista NÃO é gravada pelo BaseRepository, por mais que a tela a envie.
  'nome', 'cpf', 'rg_cedula', 'telefone', 'cnh', 'cnh_categoria',
  'cnh_vencimento', 'email', 'observacoes', 'ativo',
  // CCT (26/11/2026): tipo do documento de `rg_cedula` (≤3, ex. RG/CI) — condutor estrangeiro no XML da manifestação.
  'documento_tipo',
];

class MotoristasController extends BaseController {
  constructor() {
    super(new BaseRepository('motoristas', COLS, {
      searchCols: ['nome', 'cpf', 'rg_cedula', 'cnh'],
      orderBy: 'nome',
    }));
  }
}

export const motoristasController = new MotoristasController();
