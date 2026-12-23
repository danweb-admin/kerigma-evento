import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { EventoService } from 'src/app/admin/services/eventos.service';
import { ValidateService } from '../services/validate.service';
import { ToastrService } from 'ngx-toastr';

interface Decanato {
  id: string;
  name: string;
}

@Component({
  selector: 'app-inscricao-dialog',
  styleUrls: ['./inscricao-dialog.component.scss'],
  templateUrl: './inscricao-dialog.component.html',
})
export class InscricaoDialogComponent implements OnInit, AfterViewInit{
  @Input() show = false;
  @Output() closed = new EventEmitter<void>();
  @Input() eventoId!: string;
  @ViewChild('cpfInput') cpfInput!: ElementRef;
  
  selectedTab: 'inscricao' | 'pagamento' = 'inscricao';
  
  inscricaoForm: FormGroup;
  decanatos: Decanato[] = [];
  
  grupos: any[] = [];
  gruposComFiltro: any[] = []; 
  
  semGrupo = false;
  eventoGratuito = false;
  permitirPagamento = false;
  
  valorInscricao!: number;
  valorInscricaoOriginal!: number;

  formaSelecionada: 'pix' | 'cartao' | 'dinheiro' | null = null;
  modoVisualizacao = false;
  qrCode = false;
  mostrarCartao =  true;
  mostrarQRCode =  true;
  bloquearConfirmar = false;
  qrCodeLink: string  = ''
  qrCodePNG: string  = ''
  eventoEspecial: boolean = false;
  
  pixCopiaECola: string = '';
  copiado = false;
  codigoInscricao: string = '';
  linkPgtoCartao: string = '';
  pagoDinheiro: boolean = false;
  habilitarPix: boolean = false;
  habilitarCartao: boolean = false;
  habilitarDinheiro: boolean = false;
  
  qtdParcelas: number = 1;
  // Tempo total do Pix (em segundos)
  tempoTotalPix = 15 * 60; // 15 minutos
  tempoRestante = this.tempoTotalPix;
  camposDinamicos: any[] = [];

  arrayCamisetaInfantil: any[] = ['02 (L30 - C38) - Infantil','04 (L32 - C42) - Infantil','06 (L34 - C44) - Infantil','08 (L36 - C48) - Infantil','10 (L38 - C52) - Infantil','12 (L40 - C56) - Infantil', '14 (L42 - C58) - Infantil', '16 (L44 - C62) - Infantil' ]
  
  pixExpirado = false;
  private timerPix: any;
  statusPagamento: 'PENDENTE' | 'PAGO' | 'EXPIRADO' | 'GRATUITO' = 'PENDENTE';
  private pollingPix: any;
  
  constructor(private fb: FormBuilder,
    private service: EventoService,
    private validateService: ValidateService,
    private toastr: ToastrService
  ) {
    this.inscricaoForm = this.fb.group({
      eventoId: this.eventoId,
      cpf: ['', Validators.required],
      nome: ['', Validators.required],
      email: ['', [Validators.required]],
      telefone: ['', Validators.required],
      decanatoId: [''],
      grupoOracaoId: [''],
      semGrupo: [false],
      servoId: [''],
      tipoPagamento: this.formaSelecionada,
      valorInscricao: [],
      numeroCartao: [],
      nomeCartao: [],
      validade: [],
      cvv: [],
      quantidadeParcelas: [0]
      
    });
  }
  
  
  ngOnInit(): void {
    // this.carregarDecanato();
    // this.carregarGrupoOracoes();
    this.carregarCampos();
    this.getEventoById();
    
    this.inscricaoForm.patchValue({ eventoId: this.eventoId });
    
    this.inscricaoForm.get('decanatoId')?.valueChanges.subscribe(decanatoId => {
      if (decanatoId) {
        this.gruposComFiltro = this.filtrarGruposPorDecanato(decanatoId)
      } else {
        this.gruposComFiltro = [];
        this.inscricaoForm.patchValue({ grupoOracaoId: '' });
      }
    });
    
    this.inscricaoForm.get('semGrupo')?.valueChanges.subscribe((value) => {
      this.semGrupo = value;
      
      if (value) {
        // desmarca e desativa decanato/grupo
        this.inscricaoForm.patchValue({
          decanatoId: '',
          grupoOracaoId: ''
        });
        this.inscricaoForm.get('decanatoId')?.disable();
        this.inscricaoForm.get('grupoOracaoId')?.disable();
      } else {
        // reativa os campos
        this.inscricaoForm.get('decanatoId')?.enable();
        this.inscricaoForm.get('grupoOracaoId')?.enable();
      }
    });
    
    this.buscaLoteInscricao();

  }
  
  ngAfterViewInit(): void {
    this.configuraEventoEspecial();
  }
  
  configuraEventoEspecial(){
    // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> CURANDO GERACOES IBIPORA
    if (this.eventoId.toUpperCase() === 'B2C93280-1B2F-4AD2-8AD2-8A09D5341388') {
      this.eventoEspecial = true;
    }
  }
  
  formatarTempo(): string {
    const min = Math.floor(this.tempoRestante / 60);
    const sec = this.tempoRestante % 60;
    return `${min}:${sec.toString().padStart(2, '0')}`;
  }
  
  iniciarVerificacaoPagamento() {
    this.pollingPix = setInterval(() => {
      this.service.verificarStatus(this.codigoInscricao)
      .subscribe(
        response => {
          if (response.status === 'PAGO') {
            clearInterval(this.pollingPix);
            clearInterval(this.timerPix);
            
            this.statusPagamento = 'PAGO';
          }
        },
        (error: any) =>{
          console.log(error);
          
        });
      }, 5000); // a cada 5 segundos
    }
    
    
    buscaLoteInscricao(){
      this.service.getLoteInscricao(this.eventoId).subscribe({
        next: (valor) => {
          
          this.valorInscricao = valor;
          this.valorInscricaoOriginal = valor;
          this.inscricaoForm.patchValue({valorInscricao: valor});
        },
        error: (e) => {
          
          this.toastr.error('Evento não está ativo para receber Inscrições!');
          this.bloquearConfirmar = true;
          this.valorInscricao = 0;
        }
      });
    }
    
    proximo() {
      
      if (this.inscricaoForm.invalid) {
        this.inscricaoForm.markAllAsTouched();
        return;
      }


      let nome = this.inscricaoForm.get('nome')?.value
      
      let nomeValidado = nome.split(' ');

      if (nomeValidado.length < 2){
        this.toastr.error('Informe o nome completo!');
        return

      }
      var quantidade = this.inscricaoForm.get('quantidade')
      
      if (!this.eventoEspecial){
        if (quantidade != null){
          var valueQtd = parseInt(quantidade?.value);
          
          if (valueQtd == 0){
            this.toastr.error('Quantidade não pode ser 0!');
            return;
          }
          
          this.valorInscricao = this.valorInscricao * valueQtd;
          this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
        }
      }
      
      this.configuraEventoRccRS();

      this.configuraEventoAlimentacaoNoiteLouvor();

      this.configuraEventoMaranathaPorecatu();
      
      this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      
      
      if (this.inscricaoForm.invalid) {
        this.inscricaoForm.markAllAsTouched();
        return;
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> COSTELA FOGO DE CHAO
      if (this.eventoId.toUpperCase() === '70A18C14-D595-4984-8BC4-1CC0003F9490') {
        if (this.valorInscricaoOriginal === undefined){
          this.valorInscricaoOriginal = this.valorInscricao
        }

        this.valorInscricao = this.valorInscricaoOriginal

        let quantidadeConvite = this.inscricaoForm.value["quantidadedeconvite"];
        let criançasate7anos = this.inscricaoForm.value["criançasate7anos"];

        let somaConvite = 0
        let somaCrianca = 0

        if (quantidadeConvite > 0){
          somaConvite = quantidadeConvite * this.valorInscricaoOriginal
        }

        if (criançasate7anos > 0){
          somaCrianca = criançasate7anos * 30
        }

        
        this.valorInscricao =  somaConvite + somaCrianca


        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }
      
      this.selectedTab = 'pagamento'
      this.bloquearConfirmar = false;
      
      // verifica se atingiu o limite de participantes
      this.service.getLimiteParticipantes(this.eventoId).subscribe({
        next: (valor) => {
          if (!valor){
            this.toastr.error('As inscrições desse Evento foram encerradas!');
            this.bloquearConfirmar = true;
          }
        }
      });
    }
    
    configuraEventoRccRS(){
      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> RCC RS
      if (this.eventoId.toUpperCase() === '3F8692BD-0253-43B1-B5DE-CFFA526FE5A2') {
        
        let acomodacao = this.inscricaoForm.value.acomodaçao;
        
        switch (acomodacao) {
          case 'Casa Família':
          this.valorInscricao = 130
          break;
          case 'Duplo':
          this.valorInscricao = 190
          break;
          case 'Individual':
          this.valorInscricao = 240
          break;
          
        }
      }
    }

    configuraEventoAlimentacaoNoiteLouvor(){
      
      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> ALIMENTACAO NOITE DE LOUVOR
      if (this.eventoId.toUpperCase() === '020C020E-41DC-47F6-BB18-8046B77E00A2') {
        
        this.valorInscricao = 0
        
        let somaCheesSalada = 0
        let cheesesalada = this.inscricaoForm.value["cheesesalada"];

        somaCheesSalada = cheesesalada * 30


        let somaCheeseBurguer = 0
        let cheeseBurgue = this.inscricaoForm.value["cheeseburger"];

        somaCheeseBurguer = cheeseBurgue * 30

        let somaCocaLata = 0
        let cocalata = this.inscricaoForm.value["coca-lata"];

        somaCocaLata = cocalata * 6.5

        let somaCocaZeroLata = 0
        let cocaZerolata = this.inscricaoForm.value["cocazero-lata"];

        somaCocaZeroLata = cocaZerolata * 6.5

        let somaGuaranaLata = 0
        let guaranalata = this.inscricaoForm.value["guarana-lata"];

        somaGuaranaLata = guaranalata * 6.5

        
        let somaaguacomgas = 0
        let aguacomgas = this.inscricaoForm.value["aguacomgas"];

        somaaguacomgas = aguacomgas * 4.5

        let somaaguasemgas = 0
        let aguasemgas = this.inscricaoForm.value["aguacomgas"];

        somaaguasemgas = aguasemgas * 4.5

        let somacookie = 0
        let cookie = this.inscricaoForm.value["cookie"];

        somacookie = cookie * 18

        this.valorInscricao = somaCheesSalada  + somaCheeseBurguer  + somaCocaLata + somaCocaZeroLata + somaGuaranaLata + somaaguacomgas + somaaguasemgas + somacookie;
        this.valorInscricaoOriginal = this.valorInscricao
      
      }
    }

    configuraEventoMaranathaPorecatu(){
      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> MARANATHA - "Eis que tudo se fez novo"
      if (this.eventoId.toUpperCase() === '4B7C95E5-BC1D-4F0B-B11B-2E3F611F94F2') {
        
        let camiseta = this.inscricaoForm.value["comprarcamiseta?"];

        if (camiseta === "SIM"){
          this.valorInscricaoOriginal = this.valorInscricao;
          this.valorInscricao += 58;
        }
        
        let tamanhoCamiseta = this.inscricaoForm.value["tamanhodacamiseta"];

        if (this.arrayCamisetaInfantil.includes(tamanhoCamiseta)) {
          this.valorInscricao = this.valorInscricao - this.valorInscricaoOriginal
        
        }
        
      }
    }


    configuraCostelaFogoChao1(){
      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> MARANATHA - "Eis que tudo se fez novo"
      if (this.eventoId.toUpperCase() === '70A18C14-D595-4984-8BC4-1CC0003F9490') {
        
        let camiseta = this.inscricaoForm.value["comprarcamiseta?"];

        if (camiseta === "SIM"){
          this.valorInscricaoOriginal = this.valorInscricao;
          this.valorInscricao += 58;
        }
        
        let tamanhoCamiseta = this.inscricaoForm.value["tamanhodacamiseta"];

        if (this.arrayCamisetaInfantil.includes(tamanhoCamiseta)) {
          this.valorInscricao = this.valorInscricao - this.valorInscricaoOriginal
        
        }
        
      }
    }
    
    fechar() {
      this.closed.emit();
    }
    
    salvar() {
      if (this.inscricaoForm.valid) {
        console.log('Dados inscrição:', this.inscricaoForm.value);
        this.selectedTab = 'pagamento';
      }
    }
    
    formaPagamento(forma: any){
      
      
      this.formaSelecionada = forma;
      this.inscricaoForm.patchValue({tipoPagamento: forma})

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> PROFISSIONAIS SAUDE, CURADOS PARA SERVIR, FORMACAO HUMANA 2
      if ((this.eventoId.toUpperCase() === '9B9C9C13-120E-41A7-B2E6-03047685FF3D' || this.eventoId.toUpperCase() === '4B18B4A6-3A7D-4834-A489-FCE89CEDFACB' || this.eventoId.toUpperCase() === '4118FDE3-56F0-4E42-985B-7C4D5FC3270F'  || this.eventoId.toUpperCase() === '37283D36-E382-47A2-86C8-44EB10A4618F') && forma === 'cartao') {
        this.valorInscricao = this.valorInscricaoOriginal

        this.valorInscricao = this.valorInscricao *  1.04
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> PROFISSIONAIS SAUDE, CURADOS PARA SERVIR, FORMACAO HUMANA 2
      if ((this.eventoId.toUpperCase() === '9B9C9C13-120E-41A7-B2E6-03047685FF3D' || this.eventoId.toUpperCase() === '4B18B4A6-3A7D-4834-A489-FCE89CEDFACB' || this.eventoId.toUpperCase() === '4118FDE3-56F0-4E42-985B-7C4D5FC3270F' || this.eventoId.toUpperCase() === '37283D36-E382-47A2-86C8-44EB10A4618F') && forma === 'pix') {
        if (this.valorInscricaoOriginal === undefined){
          this.valorInscricaoOriginal = this.valorInscricao
        }

        this.valorInscricao = this.valorInscricaoOriginal
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> NOITE DE LOUVOR
      if ((this.eventoId.toUpperCase() === '17E88C8A-A1DB-4B39-B6DF-40D91813424C'  || this.eventoId.toUpperCase() === 'A8E8024A-BEC4-469F-8EE6-86BE9081D289') && forma === 'cartao') {
        this.valorInscricao = this.valorInscricaoOriginal

        this.valorInscricao = this.valorInscricao *  1.06
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> NOITE DE LOUVOR
      if ((this.eventoId.toUpperCase() === '17E88C8A-A1DB-4B39-B6DF-40D91813424C' || this.eventoId.toUpperCase() === 'A8E8024A-BEC4-469F-8EE6-86BE9081D289')  && forma === 'pix') {
        if (this.valorInscricaoOriginal === undefined){
          this.valorInscricaoOriginal = this.valorInscricao
        }

        this.valorInscricao = this.valorInscricaoOriginal
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }


      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> RCC RS
      if ((this.eventoId.toUpperCase() === 'EC0F5285-81C7-4996-AEE4-3D31C9FE5E10' || this.eventoId.toUpperCase() === '7C00F819-5939-4CFC-B107-29914A8035EB' || this.eventoId.toUpperCase() === '36D1D2C2-5560-4CD0-9B1B-DC54728A1554' || this.eventoId.toUpperCase() === '92CDE049-CA61-44BF-9DE7-358BBF568B9E') && forma === 'cartao') {
        this.valorInscricaoOriginal = this.valorInscricao

        this.valorInscricao = this.valorInscricao *  1.04
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> RCC RS
      if ((this.eventoId.toUpperCase() === 'EC0F5285-81C7-4996-AEE4-3D31C9FE5E10' || this.eventoId.toUpperCase() === '7C00F819-5939-4CFC-B107-29914A8035EB' || this.eventoId.toUpperCase() === '36D1D2C2-5560-4CD0-9B1B-DC54728A1554' || this.eventoId.toUpperCase() === '92CDE049-CA61-44BF-9DE7-358BBF568B9E') && forma === 'pix') {
        if (this.valorInscricaoOriginal === undefined){
          this.valorInscricaoOriginal = this.valorInscricao
        }

        this.valorInscricao = this.valorInscricaoOriginal
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> VISITADOS POR MARIA
      if (this.eventoId.toUpperCase() === 'CCC8913C-F056-4FD4-A3EC-E1F3EC8D0989' && forma === 'cartao') {
        

        let quantidadeCrianca = this.inscricaoForm.value["criançamenorde10anos?informarquantidade"];

        if (quantidadeCrianca > 0){
          this.valorInscricao = this.valorInscricaoOriginal;

          let valorCrianca = quantidadeCrianca * 20;
          this.valorInscricao += valorCrianca;
        }
        this.valorInscricao = this.valorInscricao *  1.04
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> VISITADOS POR MARIA
      if (this.eventoId.toUpperCase() === 'CCC8913C-F056-4FD4-A3EC-E1F3EC8D0989' && forma === 'pix') {
        if (this.valorInscricaoOriginal === undefined){
          this.valorInscricaoOriginal = this.valorInscricao
        }

        let quantidadeCrianca = this.inscricaoForm.value["criançamenorde10anos?informarquantidade"];
        
        if (quantidadeCrianca > 0){
          this.valorInscricao = this.valorInscricaoOriginal;

          let valorCrianca = quantidadeCrianca * 20;
          this.valorInscricao += valorCrianca;
        }

        if (quantidadeCrianca === 0){
          this.valorInscricao = this.valorInscricaoOriginal
        }
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})

      }
      

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> ENCONTRO MULHERES EM ORDEM DE BATALHA
      if (this.eventoId.toUpperCase() === 'A0D14510-01EC-4FF0-B6F3-F223CA84CC8B' && forma === 'cartao') {
        this.valorInscricao = this.valorInscricaoOriginal
        
        this.valorInscricao = this.valorInscricao *  1.04
        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
        
      }

      // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> ENCONTRO CURA CAMBE
      if (this.eventoId.toUpperCase() === 'A0D14510-01EC-4FF0-B6F3-F223CA84CC8B' && forma === 'pix') {
        if (this.valorInscricaoOriginal === undefined){
          this.valorInscricaoOriginal = this.valorInscricao
        }

        this.valorInscricao = this.valorInscricaoOriginal

        this.inscricaoForm.patchValue({valorInscricao: this.valorInscricao})
      }

      
    }
    
    confirmar() {

      if (this.eventoGratuito){
        this.inscricaoForm.patchValue({tipoPagamento: 'gratuito'})
      }
      
      if (!this.formaSelecionada && !this.eventoGratuito){
        this.toastr.warning('Selecione uma forma de pagamento! Pix ou Cartão')
        return;
      }
      
      if (this.valorInscricao == 0 && !this.eventoGratuito){
        this.toastr.warning('Valor da Inscrição não pode ser 0.')
        return;
      }
      
      const payload = {
        ...this.inscricaoForm.value,
        camposDinamicos: this.camposDinamicos.map(c => ({
          eventoCampoId: c.id,
          valor: this.inscricaoForm.value[c.nomeCampo]
        }))
      };
      
      // Aqui você envia a forma de pagamento para o backend
      this.service.inscricao(payload).subscribe(resp => {
      
        if (resp.tipoPagamento === 'pix'){
          this.toastr.success('A inscrição será efetivada após o pagamento, verifique seu email!');
          
          this.qrCode = true;
          this.qrCodeLink = `data:image/png;base64,${resp.linkQrCodeBase64}`;
          this.qrCodePNG = resp.linkQrCodePNG;
          this.pixCopiaECola = resp.qrCodeCopiaCola;
          this.mostrarCartao = false;
          this.iniciarTimerPix();
          this.iniciarVerificacaoPagamento();
        }
        
        if (resp.tipoPagamento === 'cartao'){
          this.toastr.success('Link para pagamento com cartão de crédito foi gerado com sucesso.!');
          this.mostrarQRCode = false
          this.linkPgtoCartao = resp.linkPgtoCartao;
        }
        
        if (resp.tipoPagamento === 'dinheiro'){
          this.toastr.success('Inscrição realizada com sucesso.!');
          this.pagoDinheiro = true;
          this.statusPagamento = 'PAGO';
        }

        if (resp.tipoPagamento === 'gratuito'){
          this.toastr.success('Inscrição realizada com sucesso.!');
          this.statusPagamento = 'GRATUITO';
        }
        
        this.codigoInscricao = resp.codigoInscricao;
        this.bloquearConfirmar = true;
      },(error: any) =>{
        console.log(error);
        this.toastr.warning(error.error.message)
      });
    }
    
    iniciarTimerPix() {
      // Evita múltiplos timers
      if (this.timerPix) {
        clearInterval(this.timerPix);
      }
      
      this.pixExpirado = false;
      this.tempoRestante = this.tempoTotalPix;
      
      this.timerPix = setInterval(() => {
        this.tempoRestante--;
        
        if (this.tempoRestante <= 0) {
          clearInterval(this.timerPix);
          this.pixExpirado = true;
        }
      }, 1000);
    }
    
    
    copiarCodigoPix(event: any) {
      event.preventDefault();
      navigator.clipboard.writeText(this.pixCopiaECola)
      .then(() => {
        this.toastr.info('Código PIX copiado!')
      })
      .catch(err => {
        console.error('Erro ao copiar PIX: ', err);
      });
    }
    
    voltar(){
      this.selectedTab = 'inscricao'
      this.valorInscricao = this.valorInscricaoOriginal;
    }
    
    getEventoById(){
      this.service.getById(this.eventoId).subscribe(resp => {
        
        this.eventoGratuito = resp.eventoGratuito;
        this.habilitarCartao = resp.habilitarCartao;
        this.habilitarPix = resp.habilitarPix;
        this.habilitarDinheiro = resp.habilitarDinheiro;
        this.qtdParcelas = resp.qtdParcelas;
      });
    }
    
    validarCpf(event: any) {
      let cpf = event.target.value;
      
      
      
      if (!this.validateService.validarCpf(cpf)){
        this.toastr.warning("CPF Inválido.")
        
        setTimeout(() => {
          this.cpfInput.nativeElement.focus();
        }, 0);
        
        return;
      }
      
      this.service.verificarCPF(cpf,this.eventoId).subscribe(resp => {
        this.inscricaoForm.patchValue({
          servoId: resp.id,
          cpf: cpf,
          nome: resp.nome,
          email: resp.email.toLowerCase(),
          telefone: resp.telefone,
          decanatoId: resp.decanatoId,
          grupoOracaoId: resp.grupoOracaoId
        });
        
        this.valorInscricao = resp.valorInscricao;
        
        this.inscricaoForm.get('semGrupo')?.disable();
        
        this.modoVisualizacao = true;
        
        if (resp.status == 'pagamento_confirmado'){
          this.statusPagamento = 'PAGO'
        }
        
        if (resp.status == 'pendente'){
          if (resp.tipoPagamento === 'pix'){
            this.toastr.success('A inscrição será efetivada após o pagamento, verifique seu email!');
            
            this.qrCode = true;
            this.qrCodeLink = `data:image/png;base64,${resp.linkQrCodeBase64}`;
            this.qrCodePNG = resp.linkQrCodePNG;
            this.pixCopiaECola = resp.qrCodeCopiaCola;
            this.mostrarCartao = false;
            this.iniciarTimerPix();
            this.iniciarVerificacaoPagamento();
          }
          
          if (resp.tipoPagamento === 'cartao'){
            this.toastr.success('Link para pagamento com cartão de crédito foi gerado com sucesso.!');
            this.mostrarQRCode = false
            this.linkPgtoCartao = resp.linkPgtoCartao;
          }
          
          if (resp.tipoPagamento === 'dinheiro'){
            this.toastr.success('Inscrição realizada com sucesso.!');
            this.pagoDinheiro = true;
            this.statusPagamento = 'PAGO';
          }
        }
        
        this.codigoInscricao = resp.codigoInscricao;
        this.bloquearConfirmar = true;
        
      },(error: any) =>{
        if (error.status === 404) {
          // Usuário não encontrado — habilita todos os campos
          this.inscricaoForm.get('nome')?.enable();
          this.inscricaoForm.get('telefone')?.enable();
          this.inscricaoForm.get('decanatoId')?.enable();
          this.inscricaoForm.get('grupoOracaoId')?.enable();
          this.inscricaoForm.get('email')?.enable();
          
          // this.toastr.info('Cadastro não encontrado, preencha seus dados.');
        } else {
          this.toastr.error('Erro ao buscar CPF.');
        }
        
      });
    }
    
    irParaPagamento(event: any){
      event.preventDefault();
      if (this.linkPgtoCartao) {
        window.open(this.linkPgtoCartao, '_blank');
      }
    }
    
    selecionarForma(forma: 'pix' | 'cartao') {
      this.formaSelecionada = forma;
    }
    
    getDescricaoForma(forma: string): string {
      return forma === 'pix'
      ? 'Pagamento via Pix (QR Code instantâneo)'
      : 'Pagamento com Cartão de Crédito';
    }
    
    carregarDecanato(){
      this.service.getDecanatos().subscribe(resp => {
        this.decanatos = resp;
      })
    }
    
    carregarGrupoOracoes() {
      this.service.getGrupoOracoes().subscribe(resp => {
        this.grupos = resp;
      })
    }
    
    carregarCampos() {
      this.service.getCarregaCampos(this.eventoId)
      .subscribe(campos => {
        this.camposDinamicos = campos;
        
        
        campos.forEach(campo => {
          
          this.inscricaoForm.addControl(
            campo.nomeCampo,
            new FormControl(
              '',
              campo.obrigatorio ? Validators.required : null
            )
          );
        });

        // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> VISITADOS POR MARIA
        if (this.eventoId.toUpperCase() === 'CCC8913C-F056-4FD4-A3EC-E1F3EC8D0989') {
          
          this.inscricaoForm.patchValue({'criançamenorde10anos?informarquantidade': 0})
        }
        
        // ESSA CONFIGURACAO É ESPECIFICA PARA O EVENTO -> ALIMENTACAO NOITE DE LOUVOR
        if (this.eventoId.toUpperCase() === '020C020E-41DC-47F6-BB18-8046B77E00A2') {
          
          this.inscricaoForm.patchValue({'cheesesalada': 0})
          this.inscricaoForm.patchValue({'cheeseburger': 0})
          this.inscricaoForm.patchValue({'coca-lata': 0})
          this.inscricaoForm.patchValue({'guarana-lata': 0})
          this.inscricaoForm.patchValue({'cocazero-lata': 0})
          this.inscricaoForm.patchValue({'aguacomgas': 0})
          this.inscricaoForm.patchValue({'aguasemgas': 0})
          this.inscricaoForm.patchValue({'cookie': 0})

        }

      });
    }
    
    
    filtrarGruposPorDecanato(decanatoId: string): any[] {
      return this.grupos.filter(g =>
        g.paroquiaCapela?.decanatoSetor?.id === decanatoId
      );
    }
  }
  
  
  
