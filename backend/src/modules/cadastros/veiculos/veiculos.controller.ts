import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'tipo', 'placa', 'uf', 'proprio', 'motorista_id', 'transportadora_id',
  'reboque_id', 'semi_reboque_id', 'marca', 'ano', 'renavam',
  'tipo_rodado', 'tipo_carroceria', 'capacidade', 'tara', 'frete', 'descricao',
  // 27/11/2026: os dados do DONO (nome, documento, IE, RNTRC, tipo, UF, cidade, país, endereço) NÃO são mais gravados
  // por aqui — moram em proprietarios_veiculo. A tela recebe esses campos já resolvidos pela view; se continuassem
  // graváveis, trocar o dono regravaria nas colunas antigas os dados do dono ANTERIOR.
  'proprietario_responsavel', 'ativo',
  // CCT (26/11/2026, db/cct_manifestacao_tenant.sql): unidade no NOME — `tara`/`capacidade` antigos misturam kg/t.
  'chassi', 'tara_kg', 'capacidade_tracao_t',
  // MDF-e (27/11/2026, db/mdfe_dados_reais_2026-11-27.sql): capacidade de CARGA em kg — exigida em cada reboque.
  'capacidade_kg',
  // 27/11/2026: o dono é cadastro PRÓPRIO (proprietarios_veiculo); a tela grava só o vínculo.
  'proprietario_id',
];

class VeiculosController extends BaseController {
  constructor() {
    super(new BaseRepository('veiculos', COLS, {
      searchCols: ['placa', 'marca', 'renavam', 'proprietario_nome'],
      orderBy: 'placa',
      // Lê da view: proprietario_* vêm do cadastro de proprietários (com fallback às colunas antigas sem vínculo).
      readFrom: 'veiculos_com_dono',
    }));
  }
}

export const veiculosController = new VeiculosController();
