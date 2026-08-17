import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { mensagemDeErro } from '../nucleo/api';
import { Plano } from '../planos/plano';
import {
  Beneficiario,
  BeneficiarioParaAtualizar,
  BeneficiarioParaCriar,
  StatusBeneficiario
} from './beneficiario';
import { BeneficiarioServico } from './beneficiario-servico';

@Component({
  selector: 'app-beneficiario-formulario',
  templateUrl: './beneficiario-formulario.html',
  styleUrl: '/beneficiario-formulario.css'
})
export class BeneficiarioFormulario {
  private readonly servico = inject(BeneficiarioServico);
  private readonly destroyRef = inject(DestroyRef);

  readonly planos = input<Plano[]>([]);
  readonly beneficiarioParaEditar = input<Beneficiario | null>(null);

  readonly salvou = output<void>();
  readonly cancelou = output<void>();

  protected readonly erroDoFormulario = signal<string | null>(null);
  protected readonly salvando = signal(false);

  protected readonly campoNome = signal('');
  protected readonly campoCpf = signal('');
  protected readonly campoDataNascimento = signal('');
  protected readonly campoPlanoId = signal('');
  protected readonly campoStatus = signal<StatusBeneficiario>('ATIVO');

  protected get emEdicao(): boolean {
    return this.beneficiarioParaEditar() !== null;
  }
  private somenteDigitos(valor: string): string {
    return valor.replace(/\D/g, '');
  }

  constructor() {
    effect(() => {
      const beneficiario = this.beneficiarioParaEditar();
      this.erroDoFormulario.set(null);

      if (beneficiario) {
        this.campoNome.set(beneficiario.nome_completo);
        this.campoCpf.set(beneficiario.cpf);
        this.campoDataNascimento.set(beneficiario.data_nascimento);
        this.campoPlanoId.set(beneficiario.plano_id);
        this.campoStatus.set(beneficiario.status);
      } else {
        this.campoNome.set('');
        this.campoCpf.set('');
        this.campoDataNascimento.set('');
        this.campoPlanoId.set(this.planos()[0]?.id ?? '');
        this.campoStatus.set('ATIVO');
      }
    });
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
    const cpfLimpo = this.somenteDigitos(this.campoCpf());

    if (!this.emEdicao && !/^\d{11}$/.test(cpfLimpo)) {
      this.erroDoFormulario.set('CPF precisa ter exatamente 11 dígitos numéricos.');
      return;
    }
  

    const erroDeValidacao = this.validarCamposComuns();
    if (erroDeValidacao) {
      this.erroDoFormulario.set(erroDeValidacao);
      return;
    }

    this.salvando.set(true);
    this.erroDoFormulario.set(null);

    if (!this.emEdicao) {
      const payload: BeneficiarioParaCriar = {
        nome_completo: this.campoNome().trim(),
        cpf: cpfLimpo,
        data_nascimento: this.campoDataNascimento(),
        plano_id: this.campoPlanoId()
      };

      this.servico
        .criar(payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.salvando.set(false);
            this.salvou.emit();
          },
          error: (resposta: HttpErrorResponse) => {
            this.salvando.set(false);
            this.erroDoFormulario.set(mensagemDeErro(resposta));
          }
        });
      return;
    }

    const beneficiario = this.beneficiarioParaEditar();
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
          this.salvou.emit();
        },
        error: (resposta: HttpErrorResponse) => {
          this.salvando.set(false);
          this.erroDoFormulario.set(mensagemDeErro(resposta));
        }
      });
  }

  protected cancelar(): void {
    this.cancelou.emit();
  }
}