import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { mensagemDeErro } from '../nucleo/api';
import { Plano } from '../planos/plano';
import { PlanoServico } from '../planos/plano-servico';
import {
  Beneficiario,
  BeneficiarioParaAtualizar,
  BeneficiarioParaCriar,
  FiltrosDeBeneficiarios,
  StatusBeneficiario
} from './beneficiario';
import { BeneficiarioServico } from './beneficiario-servico';

type ModoDoFormulario = 'fechado' | 'criar' | 'editar';

@Component({
  selector: 'app-beneficiarios-lista',
  templateUrl: './beneficiarios-lista.html',
  styleUrl: './beneficiarios-lista.css',
  imports: [DatePipe]
})
export class BeneficiariosLista {
  private readonly servico = inject(BeneficiarioServico);
  private readonly servicoDePlanos = inject(PlanoServico);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly planos = signal<Plano[]>([]);
  protected readonly beneficiarios = signal<Beneficiario[]>([]);
  protected readonly total = signal(0);
  protected readonly pagina = signal(1);
  protected readonly tamanho = signal(10);
  protected readonly statusFiltro = signal<StatusBeneficiario | null>(null);
  protected readonly planoFiltro = signal<string | null>(null);
  protected readonly carregando = signal(true);
  protected readonly erro = signal<string | null>(null);

  protected readonly modoDoFormulario = signal<ModoDoFormulario>('fechado');
  protected readonly beneficiarioEmEdicao = signal<Beneficiario | null>(null);
  protected readonly erroDoFormulario = signal<string | null>(null);
  protected readonly salvando = signal(false);

  protected readonly campoNome = signal('');
  protected readonly campoCpf = signal('');
  protected readonly campoDataNascimento = signal('');
  protected readonly campoPlanoId = signal('');
  protected readonly campoStatus = signal<StatusBeneficiario>('ATIVO');

  protected readonly totalDePaginas = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.tamanho()))
  );

  constructor() {
    this.servicoDePlanos
      .listar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (planos) => this.planos.set(planos) });

    this.carregar();
  }

  protected nomeDoPlano(planoId: string): string {
    return this.planos().find((p) => p.id === planoId)?.nome ?? planoId;
  }

  protected formatarCpf(cpf: string): string {
    return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  }

  protected carregar(): void {
    this.carregando.set(true);
    this.erro.set(null);

    const filtros: FiltrosDeBeneficiarios = {
      pagina: this.pagina(),
      tamanho: this.tamanho(),
      status: this.statusFiltro(),
      plano_id: this.planoFiltro()
    };

    this.servico
      .listar(filtros)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resposta) => {
          this.beneficiarios.set(resposta.dados);
          this.total.set(resposta.total);
          this.carregando.set(false);
        },
        error: (resposta: HttpErrorResponse) => {
          this.erro.set(mensagemDeErro(resposta));
          this.carregando.set(false);
        }
      });
  }

  protected aplicarFiltroDeStatus(status: string): void {
    this.statusFiltro.set(status ? (status as StatusBeneficiario) : null);
    this.pagina.set(1);
    this.carregar();
  }

  protected aplicarFiltroDePlano(planoId: string): void {
    this.planoFiltro.set(planoId || null);
    this.pagina.set(1);
    this.carregar();
  }

  protected irParaPaginaAnterior(): void {
    if (this.pagina() > 1) {
      this.pagina.set(this.pagina() - 1);
      this.carregar();
    }
  }

  protected irParaProximaPagina(): void {
    if (this.pagina() < this.totalDePaginas()) {
      this.pagina.set(this.pagina() + 1);
      this.carregar();
    }
  }

  protected abrirFormularioDeCriacao(): void {
    this.modoDoFormulario.set('criar');
    this.beneficiarioEmEdicao.set(null);
    this.erroDoFormulario.set(null);
    this.campoNome.set('');
    this.campoCpf.set('');
    this.campoDataNascimento.set('');
    this.campoPlanoId.set(this.planos()[0]?.id ?? '');
    this.campoStatus.set('ATIVO');
  }

  protected abrirFormularioDeEdicao(beneficiario: Beneficiario): void {
    this.modoDoFormulario.set('editar');
    this.beneficiarioEmEdicao.set(beneficiario);
    this.erroDoFormulario.set(null);
    this.campoNome.set(beneficiario.nome_completo);
    this.campoCpf.set(beneficiario.cpf);
    this.campoDataNascimento.set(beneficiario.data_nascimento);
    this.campoPlanoId.set(beneficiario.plano_id);
    this.campoStatus.set(beneficiario.status);
  }

  protected fecharFormulario(): void {
    this.modoDoFormulario.set('fechado');
    this.beneficiarioEmEdicao.set(null);
    this.erroDoFormulario.set(null);
  }

  protected validarCamposComuns(): string | null {
    if (this.campoNome().trim().length < 3) {
      return 'Nome completo precisa ter ao menos 3 caracteres.';
    }
    if (!this.campoPlanoId()) {
      return 'Selecione um plano.';
    }
    const dataInformada = new Date(this.campoDataNascimento());
    if (!this.campoDataNascimento() || dataInformada >= new Date()) {
      return 'Data de nascimento precisa ser uma data no passado.';
    }
    return null;
  }

  protected salvar(): void {
    if (this.modoDoFormulario() === 'criar') {
      if (!/^\d{11}$/.test(this.campoCpf())) {
        this.erroDoFormulario.set('CPF precisa ter exatamente 11 dígitos numéricos.');
        return;
      }
    }

    const erroDeValidacao = this.validarCamposComuns();
    if (erroDeValidacao) {
      this.erroDoFormulario.set(erroDeValidacao);
      return;
    }

    this.salvando.set(true);
    this.erroDoFormulario.set(null);

    if (this.modoDoFormulario() === 'criar') {
      const payload: BeneficiarioParaCriar = {
        nome_completo: this.campoNome().trim(),
        cpf: this.campoCpf(),
        data_nascimento: this.campoDataNascimento(),
        plano_id: this.campoPlanoId()
      };

      this.servico
        .criar(payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.salvando.set(false);
            this.fecharFormulario();
            this.carregar();
          },
          error: (resposta: HttpErrorResponse) => {
            this.salvando.set(false);
            this.erroDoFormulario.set(mensagemDeErro(resposta));
          }
        });
      return;
    }

    const beneficiario = this.beneficiarioEmEdicao();
    if (!beneficiario) {
      return;
    }

    const payload: BeneficiarioParaAtualizar = {
      nome_completo: this.campoNome().trim(),
      data_nascimento: this.campoDataNascimento(),
      plano_id: this.campoPlanoId(),
      status: this.campoStatus()
    };

    this.servico
      .atualizar(beneficiario.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.salvando.set(false);
          this.fecharFormulario();
          this.carregar();
        },
        error: (resposta: HttpErrorResponse) => {
          this.salvando.set(false);
          this.erroDoFormulario.set(mensagemDeErro(resposta));
        }
      });
  }

  protected excluir(beneficiario: Beneficiario): void {
    this.erro.set(null);

    this.servico
      .excluir(beneficiario.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.carregar(),
        error: (resposta: HttpErrorResponse) => {
          this.erro.set(mensagemDeErro(resposta));
        }
      });
  }
}