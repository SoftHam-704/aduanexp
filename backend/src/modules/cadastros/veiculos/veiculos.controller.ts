import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'tipo', 'placa', 'uf', 'proprio', 'motorista_id', 'transportadora_id',
  'reboque_id', 'semi_reboque_id', 'marca', 'ano', 'renavam',
  'tipo_rodado', 'tipo_carroceria', 'capacidade', 'tara', 'frete', 'descricao',
  'proprietario_nome', 'proprietario_cpf_cnpj', 'proprietario_ie', 'proprietario_rntrc',
  'proprietario_tipo', 'proprietario_uf', 'proprietario_cidade', 'proprietario_pais',
  'proprietario_responsavel', 'ativo',
  // CCT (26/11/2026, db/cct_manifestacao_tenant.sql): unidade no NOME — `tara`/`capacidade` antigos misturam kg/t.
  'chassi', 'tara_kg', 'capacidade_tracao_t', 'proprietario_pais_id', 'proprietario_endereco',
  // MDF-e (27/11/2026, db/mdfe_dados_reais_2026-11-27.sql): capacidade de CARGA em kg — exigida em cada reboque.
  'capacidade_kg',
];

class VeiculosController extends BaseController {
  constructor() {
    super(new BaseRepository('veiculos', COLS, {
      searchCols: ['placa', 'marca', 'renavam'],
      orderBy: 'placa',
    }));
  }
}

export const veiculosController = new VeiculosController();
