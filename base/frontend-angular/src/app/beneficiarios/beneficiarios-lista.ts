import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { mensagemDeErro } from '../nucleo/api';
import { Plano } from '../planos/plano';
import { PlanoServico } from '../planos/plano-servico';
import { Beneficiario, FiltrosDeBeneficiarios, StatusBeneficiario } from './beneficiario';
import { BeneficiarioFormulario } from './beneficiario-formulario';
import { BeneficiarioServico } from './beneficiario-servico';

type ModoDoFormulario = 'fechado' | 'criar' | 'editar';

@Component({
  selector: 'app-beneficiarios-lista',
  templateUrl: './beneficiarios-lista.html',
  styleUrl: './beneficiarios-lista.css',
  imports: [BeneficiarioFormulario, DatePipe]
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
  }

  protected abrirFormularioDeEdicao(beneficiario: Beneficiario): void {
    this.modoDoFormulario.set('editar');
    this.beneficiarioEmEdicao.set(beneficiario);
  }

  protected aoSalvar(): void {
    this.modoDoFormulario.set('fechado');
    this.beneficiarioEmEdicao.set(null);
    this.carregar();
  }

  protected aoCancelar(): void {
    this.modoDoFormulario.set('fechado');
    this.beneficiarioEmEdicao.set(null);
  }

 protected excluir(beneficiario: Beneficiario): void {
  const confirmou = confirm(`Excluir o beneficiário "${beneficiario.nome_completo}"?`);
  if (!confirmou) {
    return;
  }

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