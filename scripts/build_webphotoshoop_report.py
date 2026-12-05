from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import os, textwrap

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs'/'reports'
IMG=OUT/'images'
IMG.mkdir(parents=True,exist_ok=True)
PYTHON=r'C:\Windows\Fonts\times.ttf'
FONT=r'C:\Windows\Fonts\segoeui.ttf'
FONT_B=r'C:\Windows\Fonts\segoeuib.ttf'

# Diagrams matching a restrained, report-style palette.
NAVY='#243A57'; BLUE='#3E6A93'; PALE='#EDF3F8'; GOLD='#C69B4A'; GRAY='#52606D'; WHITE='#FFFFFF'; LINE='#9EB0C1'
def draw_diagram(path, title, boxes, arrows, size=(1500,800)):
    im=Image.new('RGB',size,WHITE); d=ImageDraw.Draw(im)
    titlefont=ImageFont.truetype(FONT_B,34); boxfont=ImageFont.truetype(FONT_B,25); small=ImageFont.truetype(FONT,22)
    d.text((size[0]//2,34),title,font=titlefont,fill=NAVY,anchor='mt')
    for a,b in arrows:
        x1,y1=boxes[a]['c']; x2,y2=boxes[b]['c']
        d.line((x1,y1,x2,y2),fill=LINE,width=5)
        import math
        ang=math.atan2(y2-y1,x2-x1); L=18
        p1=(x2-L*math.cos(ang-0.45),y2-L*math.sin(ang-0.45)); p2=(x2-L*math.cos(ang+0.45),y2-L*math.sin(ang+0.45))
        d.polygon([(x2,y2),p1,p2],fill=LINE)
    for key,v in boxes.items():
        x,y=v['xy']; w,h=v['wh']; fill=v.get('fill',PALE)
        d.rounded_rectangle((x,y,x+w,y+h),radius=18,fill=fill,outline=BLUE,width=3)
        lines=v['text'].split('\n'); heights=[]
        for s in lines: heights.append(d.textbbox((0,0),s,font=boxfont)[3])
        yy=y+(h-sum(heights)-8*(len(lines)-1))//2
        for s,hh in zip(lines,heights): d.text((x+w/2,yy),s,font=boxfont,fill=NAVY,anchor='mt'); yy+=hh+8
    im.save(path)

boxes={
 'user':{'xy':(50,300),'wh':(230,150),'c':(280,375),'text':'Пользователь'},
 'ui':{'xy':(400,110),'wh':(300,170),'c':(550,280),'text':'React + TypeScript\nИнтерфейс редактора'},
 'canvas':{'xy':(850,90),'wh':(300,170),'c':(1000,260),'text':'Canvas / редактор\nСлои, инструменты'},
 'ops':{'xy':(850,350),'wh':(300,170),'c':(1000,520),'text':'Обработка в браузере\nCanvas API'},
 'export':{'xy':(1220,350),'wh':(230,170),'c':(1335,520),'text':'Файл на\nустройство'},
 'server':{'xy':(400,500),'wh':(300,170),'c':(550,585),'text':'Node.js сервер\nAPI и аккаунты'},
 'users':{'xy':(50,600),'wh':(230,130),'c':(165,665),'text':'Хеши паролей\nи сессии'},
}
draw_diagram(IMG/'webphotoshoop-architecture.png','Архитектура WebPhotoShoop',boxes,[('user','ui'),('ui','canvas'),('canvas','ops'),('ops','export'),('ui','server'),('server','users')])
boxes2={
 'open':{'xy':(45,270),'wh':(240,170),'c':(165,355),'text':'Выбрать\nизображение'},
 'decode':{'xy':(340,270),'wh':(240,170),'c':(460,355),'text':'Проверить и\nдекодировать'},
 'edit':{'xy':(635,270),'wh':(240,170),'c':(755,355),'text':'Изменить слой\nили холст'},
 'history':{'xy':(930,270),'wh':(240,170),'c':(1050,355),'text':'Записать в\nисторию'},
 'save':{'xy':(1225,270),'wh':(230,170),'c':(1340,355),'text':'Экспортировать\nфайл'},
 'hint':{'xy':(420,570),'wh':(660,120),'c':(750,630),'text':'Все пиксельные операции выполняются локально в браузере'},
}
draw_diagram(IMG/'webphotoshoop-workflow.png','Путь обработки изображения',boxes2,[(k,k2) for k,k2 in [('open','decode'),('decode','edit'),('edit','history'),('history','save')]])
boxes3={
 'account':{'xy':(80,270),'wh':(300,180),'c':(230,360),'text':'Регистрация / вход\nпароль пользователя'},
 'salt':{'xy':(520,120),'wh':(350,180),'c':(695,210),'text':'scrypt + уникальная\nсоль → хеш'},
 'store':{'xy':(520,480),'wh':(350,180),'c':(695,570),'text':'Файл пользователей\nна сервере'},
 'cookie':{'xy':(1040,270),'wh':(360,180),'c':(1220,360),'text':'Сессионная cookie\nHttpOnly, SameSite'},
}
draw_diagram(IMG/'webphotoshoop-security.png','Хранение учётной записи',boxes3,[('account','salt'),('salt','store'),('account','cookie')])

# Document helpers
doc=Document(); sec=doc.sections[0]
sec.page_width=Inches(8.268); sec.page_height=Inches(11.693)
sec.left_margin=Inches(1.181); sec.right_margin=Inches(.590); sec.top_margin=Inches(.788); sec.bottom_margin=Inches(.788)
sec.header_distance=Inches(.492); sec.footer_distance=Inches(.492); sec.different_first_page_header_footer=True
style=doc.styles['Normal']; style.font.name='Times New Roman'; style.font.size=Pt(14); style._element.rPr.rFonts.set(qn('w:eastAsia'),'Times New Roman')
style.paragraph_format.space_after=Pt(0); style.paragraph_format.line_spacing=1.5

def set_cell_shading(cell,fill):
    tcPr=cell._tc.get_or_add_tcPr(); shd=OxmlElement('w:shd'); shd.set(qn('w:fill'),fill); tcPr.append(shd)
def set_cell_margins(cell,top=90,start=100,bottom=90,end=100):
    tc=cell._tc; tcPr=tc.get_or_add_tcPr(); tcMar=OxmlElement('w:tcMar')
    for m,v in [('top',top),('start',start),('bottom',bottom),('end',end)]:
        node=OxmlElement('w:'+m); node.set(qn('w:w'),str(v)); node.set(qn('w:type'),'dxa'); tcMar.append(node)
    tcPr.append(tcMar)
def fmt_run(r,size=14,bold=False,italic=False):
    r.font.name='Times New Roman'; r._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),'Times New Roman'); r.font.size=Pt(size); r.bold=bold; r.italic=italic
def para(txt='',align=WD_ALIGN_PARAGRAPH.JUSTIFY,before=0,after=0,spacing=1.5,bold=False,size=14,italic=False,first=True):
    p=doc.add_paragraph(); p.alignment=align; p.paragraph_format.space_before=Pt(before); p.paragraph_format.space_after=Pt(after); p.paragraph_format.line_spacing=spacing
    if first and align==WD_ALIGN_PARAGRAPH.JUSTIFY: p.paragraph_format.first_line_indent=Inches(.39)
    r=p.add_run(txt); fmt_run(r,size,bold,italic); return p
def heading(txt):
    return para(txt.upper(),WD_ALIGN_PARAGRAPH.CENTER,before=2,after=10,spacing=1.0,bold=True,size=16,first=False)
def subheading(txt):
    return para(txt,WD_ALIGN_PARAGRAPH.LEFT,before=6,after=2,spacing=1.0,bold=True,size=14,first=False)
def page(): doc.add_page_break()
def table(headers,rows,widths=None):
    t=doc.add_table(rows=1,cols=len(headers)); t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.style='Table Grid'; t.autofit=False
    for i,x in enumerate(headers):
        c=t.rows[0].cells[i]; c.text=''; set_cell_shading(c,'DCE6F0'); set_cell_margins(c)
        if widths: c.width=Inches(widths[i])
        p=c.paragraphs[0]; p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.line_spacing=1.0
        fmt_run(p.add_run(x),13,True)
    for row in rows:
        cells=t.add_row().cells
        for i,x in enumerate(row):
            c=cells[i]; c.text=''; c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER; set_cell_margins(c)
            if widths: c.width=Inches(widths[i])
            p=c.paragraphs[0]; p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.line_spacing=1.0
            fmt_run(p.add_run(str(x)),12,False)
    doc.add_paragraph().paragraph_format.space_after=Pt(2)
    return t
def figure(path,caption,width=6.0):
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_before=Pt(4); p.paragraph_format.space_after=Pt(0); p.add_run().add_picture(str(path),width=Inches(width))
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.RIGHT; p.paragraph_format.line_spacing=1.0; p.paragraph_format.space_after=Pt(6); fmt_run(p.add_run(caption),14)
def bullet(txt):
    p=doc.add_paragraph(); p.paragraph_format.left_indent=Inches(.35); p.paragraph_format.first_line_indent=Inches(-.2); p.paragraph_format.line_spacing=1.2; p.paragraph_format.space_after=Pt(3); fmt_run(p.add_run('• '+txt),14)

# Cover
for s in ['МИНИСТЕРСТВО ОБРАЗОВАНИЯ НОВОСИБИРСКОЙ ОБЛАСТИ','ГОСУДАРСТВЕННОЕ БЮДЖЕТНОЕ ПРОФЕССИОНАЛЬНОЕ','ОБРАЗОВАТЕЛЬНОЕ УЧРЕЖДЕНИЕ НОВОСИБИРСКОЙ ОБЛАСТИ','«НОВОСИБИРСКИЙ ПОЛИТЕХНИЧЕСКИЙ КОЛЛЕДЖ»','(ГБПОУ НСО «Новосибирский политехнический колледж»)']:
    para(s,WD_ALIGN_PARAGRAPH.CENTER,spacing=1.1,size=16,bold=('БЮДЖЕТНОЕ' in s or 'ОБРАЗОВАТЕЛЬНОЕ' in s or 'ПОЛИТЕХНИЧЕСКИЙ КОЛЛЕДЖ»' in s),first=False)
para('',spacing=1.0,first=False)
para('ИТОГОВЫЙ ОТЧЁТ',WD_ALIGN_PARAGRAPH.CENTER,before=30,spacing=1.0,bold=True,size=16,first=False)
para('Тема: «WebPhotoShoop — веб-редактор растровых изображений»',WD_ALIGN_PARAGRAPH.CENTER,before=10,spacing=1.0,bold=True,size=16,first=False)
para('Выполнили студенты группы 023ИСП',WD_ALIGN_PARAGRAPH.CENTER,before=22,spacing=1.0,size=16,first=False)
para('Зиновьев Виталий',WD_ALIGN_PARAGRAPH.CENTER,spacing=1.0,size=16,first=False)
para('Поляков Иван',WD_ALIGN_PARAGRAPH.CENTER,spacing=1.0,size=16,first=False)
para('2026 г.',WD_ALIGN_PARAGRAPH.CENTER,before=50,spacing=1.0,size=16,first=False)

page(); heading('Список терминов и сокращений')
para('Краткие определения основных понятий проекта приведены в таблице 1.',first=True)
para('Таблица 1 – термины и сокращения',WD_ALIGN_PARAGRAPH.RIGHT,spacing=1.0,size=14,first=False)
table(['Термин','Значение'],[
('Canvas','Браузерная область для отрисовки и обработки растрового изображения.'),('Слой','Отдельное изображение или элемент композиции, расположенный над холстом.'),('Холст','Общая область документа, на которой собираются видимые слои.'),('Обрезка','Выбор прямоугольной области с удалением пикселей вне неё.'),('Размытие','Сглаживание деталей изображения локальным фильтром.'),('Сжатие','Запись изображения с параметром качества для уменьшения размера файла.'),('Формат','Правила кодирования данных изображения: PNG, JPEG, WebP и другие.'),('История','Последовательность состояний, позволяющая отменять и повторять операции.'),('scrypt','Функция формирования вычислительно затратного хеша пароля с солью.'),('AVIF','Современный формат изображения; доступность экспорта зависит от браузера.')],[1.35,4.7])

page(); heading('Введение')
para('WebPhotoShoop — веб-приложение для редактирования растровых изображений. Пользователь открывает фотографию в браузере, выполняет операции над холстом и слоями, затем скачивает результат. Для базовой обработки не требуется устанавливать настольный графический редактор.',first=True)
para('Актуальность проекта связана с необходимостью быстро выполнить типовые операции над изображением: изменить размер, обрезать кадр, применить размытие, сжать файл или сохранить его в другом формате. Для таких задач важно сочетать понятный интерфейс с предсказуемым экспортом и защитой учётных данных.',first=True)
subheading('Цель и задачи')
para('Цель работы — реализовать веб-редактор, в котором основные операции обработки изображения доступны в едином интерфейсе, а создание аккаунта и вход не требуют хранения пароля в открытом виде.',first=True)
for s in ['Изучить назначение и границы проекта.','Спроектировать структуру интерфейса, обработки и серверной части.','Реализовать импорт, слои, историю и инструменты редактирования.','Добавить обрезку, размытие, изменение размера и работу с форматами.','Организовать регистрацию и вход с хешированием паролей.','Провести сборку и описать проверенные сценарии и ограничения.']: bullet(s)
subheading('Объект и предмет')
para('Объект работы — браузерная система редактирования растровых изображений. Предмет работы — организация состояния документа, пиксельных преобразований, экспорта и серверной авторизации в веб-приложении.',first=True)

page(); heading('Идея проекта')
subheading('Назначение и аудитория')
para('Редактор предназначен для пользователей, которым необходимо выполнить базовую обработку фотографии без запуска тяжёлого настольного приложения. Типовой сценарий включает выбор файла, правку изображения, отмену неудачного действия и скачивание результата. Учетная запись используется для входа в систему; само изображение при редактировании не отправляется на сервер.',first=True)
subheading('Границы версии')
para('Проект ориентирован на операции над растровой графикой: импорт, работу со слоями, рисование и трансформацию активного слоя, историю, коррекцию, обрезку и экспорт. WebPhotoShoop не является полным аналогом профессионального пакета: в текущей версии нет облачного хранения проектов, совместного редактирования, полноценных масок и гарантированной поддержки всех браузерных кодеков.',first=True)
subheading('Основные пользовательские сценарии')
table(['Сценарий','Действие пользователя','Ожидаемый результат'],[
('Открытие','Выбрать файл разрешённого типа и размера','Изображение отображается как документ'),('Коррекция','Выбрать слой и применить инструмент','Изменённый результат виден на холсте'),('Обрезка','Задать область кадрирования','Документ получает выбранные границы'),('Экспорт','Выбрать формат, размер и качество','Браузер скачивает файл заданного формата'),('Аккаунт','Создать профиль или войти','Сервер создаёт или восстанавливает сеанс')],[1.0,2.4,2.65])

page(); heading('Проектирование')
subheading('Требования к системе')
table(['Группа','Требование','Решение проекта'],[
('Функциональное','Импорт распространённых изображений','Проверка типа и размера, декодирование в браузере'),('Функциональное','Редактирование и отмена','Слои, инструменты, стек истории'),('Функциональное','Получение результата','Экспорт PNG/JPEG/WebP/BMP; AVIF при поддержке браузера'),('Нефункциональное','Сохранность данных','Пиксельная обработка выполняется в клиенте'),('Нефункциональное','Защита аккаунта','Пароль хранится как scrypt-хеш с отдельной солью'),('Ограничение','Большие файлы','Лимит импорта, площади изображения и количества слоёв')],[1.1,2.35,2.6])
subheading('Компоненты и потоки данных')
para('Клиентская часть построена на React и TypeScript. Состояние документа содержит холст, слои и историю редактирования. Операции с пикселями выполняются в браузере, после чего текущая композиция преобразуется в Blob и сохраняется через механизм скачивания. Node.js обслуживает приложение и API аккаунтов; учётные записи отделены от клиентской сборки.',first=True)
figure(IMG/'webphotoshoop-architecture.png','Рисунок 1 – архитектура WebPhotoShoop',6.0)

page(); heading('Пользовательский интерфейс')
para('Интерфейс предоставляет рабочую область для холста, панель инструментов и список слоёв. В диалогах экспорта пользователь может изменить формат, размеры и качество для поддерживаемых кодеков. Инструменты обрезки и размытия находятся в панели редактора; команды применяются к документу с учётом выбранного слоя.',first=True)
subheading('Снимки интерфейса и прототип')
para('В состав проекта включены контрольные снимки нескольких этапов разработки. Поскольку они сделаны в разных версиях, каждый снимок подписан по происхождению. Макет обрезки является проектным прототипом и не используется как доказательство работы функции.',first=True)
figure(ROOT/'docs'/'verification'/'task67'/'effect.png','Рисунок 2 – реальный интерфейс редактора, версия 0.3.0',5.7)
figure(ROOT/'docs'/'verification'/'export.jpg','Рисунок 3 – ранний диалог экспорта, до версии 0.5.0',5.7)

page(); heading('Реализация обработки изображений')
subheading('Импорт и ограничения')
para('В версии 0.5.0 заявлен импорт PNG, JPEG, WebP, BMP, GIF и AVIF; GIF декодируется как одиночное изображение первого кадра. До загрузки применяются ограничения по типу и объёму файла, а для документа действует лимит площади около 8 мегапикселей. Максимальное количество слоёв ограничено 12, что снижает риск чрезмерного расхода памяти в браузере.',first=True)
subheading('Обрезка и размытие')
para('Обрезка задаёт прямоугольную область документа. Координаты выделения ограничиваются фактическими размерами холста, чтобы избежать пустого результата за его границами. Размытие изменяет пиксели активного слоя и доступно как операция редактирования. Результат включается в историю, поэтому пользователь может отменить действие.',first=True)
subheading('Изменение размера и экспорт')
para('При экспорте можно задать ширину и высоту результата с сохранением пропорций. Размеры ограничены предельной площадью документа. PNG подходит для сохранения прозрачности без потерь; JPEG даёт компактный результат с потерями; WebP и AVIF зависят от поддержки браузерного кодека. Для JPEG используется непрозрачный фон. BMP доступен как несжатый формат.',first=True)
figure(IMG/'webphotoshoop-workflow.png','Рисунок 4 – поток обработки изображения',5.9)

page(); heading('Аккаунты и защита данных')
para('Серверная часть предоставляет регистрацию, вход, выход и восстановление действующего сеанса. Для паролей используется scrypt с отдельной солью; пароль не записывается в хранилище открытым текстом. Сеансовая cookie помечается HttpOnly и SameSite. В проекте также предусмотрены ограничения запросов, проверка источника и защитные HTTP-заголовки.',first=True)
para('Постоянные записи аккаунтов хранятся на серверной стороне в файле данных, который не включается в Git. Изображения и результат пиксельной обработки в облако проекта не сохраняются. Такой подход снижает передачу фотографий, однако означает, что состояние редактора не восстановится автоматически после перезапуска или закрытия вкладки.',first=True)
figure(IMG/'webphotoshoop-security.png','Рисунок 5 – схема обработки учётных данных',5.8)
subheading('Практические ограничения безопасности')
for s in ['Для передачи настоящих паролей по публичной сети требуется HTTPS.','Сеансы привязаны к одному серверному процессу и могут быть сброшены при его перезапуске.','В проекте не заявлены подтверждение электронной почты, MFA и восстановление забытого пароля.','Файл пользователей должен оставаться вне репозитория и иметь ограниченные права доступа.']: bullet(s)

page(); heading('Проверка работоспособности')
para('Для версии 0.5.0 проверялась production-сборка приложения. Сборка `npm run build` завершилась успешно. Ранее настроенный GitHub PR прошёл проверки CI (2 из 2). Эти результаты подтверждают сборку и автоматизированные проверки на указанном коммите, но не заменяют запуск каждого сценария в каждом целевом браузере.',first=True)
para('Документы проекта содержат тестовую стратегию и список ручных сценариев: импорт, операции с холстом, история, экспорт, отказ при неверных входных данных, адаптивность и аккаунты. Часть расширенной браузерной матрицы отмечена как «не проверено» или «план».',first=True)
table(['Область','Наблюдаемый результат','Статус / оговорка'],[
('Сборка','TypeScript-проверка и production-сборка завершились без ошибки','Успешно для зафиксированной версии'),('CI GitHub','Два обязательных workflow завершились успешно','2/2; относится к PR #3'),('Инструменты','Обрезка, размытие, resize включены в проект','Повторный полный ручной прогон не заявляется'),('Форматы','PNG/JPEG/WebP/BMP и AVIF при наличии поддержки','Поведение зависит от браузерных кодеков'),('Браузеры','Есть базовая проверка встроенного Chromium','Chrome/Edge/Firefox/Safari и реальные телефоны проверять отдельно')],[1.25,2.4,2.4])
subheading('Критерии дальнейшей приёмки')
para('Перед публичным выпуском следует прогнать полный сценарий в согласованных браузерах, проверить скачанные файлы декодером, проверить прозрачность и сохранение пропорций, выполнить тесты предельных размеров и провести оценку клавиатурной доступности. Статус «не проверено» нельзя трактовать как подтверждённую совместимость.',first=True)

page(); heading('Перспективы развития')
para('Следующие улучшения следует планировать после проверки текущего функционала на целевых устройствах и фиксации дефектов. Приоритетными направлениями являются устойчивое восстановление проекта, более точное управление выделением и предсказуемая работа с большими изображениями.',first=True)
for s in ['Добавить локальное автосохранение документа с предупреждением о приватности.','Проверить все заявленные форматы импорта/экспорта в актуальных целевых браузерах.','Улучшить точность кадрирования: соотношения сторон, числовой ввод и предпросмотр.','Добавить пресеты размеров и понятный прогноз размера экспортируемого файла.','Проводить обработку больших изображений в Worker и контролировать потребление памяти.','Развивать доступность: управление клавиатурой, видимый фокус, подписи и контраст.','Для публичного запуска настроить HTTPS, резервную копию пользовательских данных и мониторинг.']: bullet(s)
heading('Заключение')
para('В ходе работы подготовлен и развивается WebPhotoShoop — редактор растровых изображений в браузере. В проект включены операции обрезки, размытия и изменения размера, настройки формата и качества экспорта, слои и история, а также серверная регистрация с scrypt-хешированием паролей.',first=True)
para('Подтверждённая production-сборка и прошедшие CI-проверки дают базовую уверенность в целостности версии 0.5.0. При этом проект имеет чёткие границы: сервер не хранит пользовательские изображения как облачные проекты, поддержка кодеков зависит от браузера, а матрица реальных устройств заполнена не полностью. Поэтому перед публичным применением необходимо расширить ручную приёмку и проверить безопасность развёртывания.',first=True)

page(); heading('Список использованных источников')
sources=[
'WebPhotoShoop. Исходный код версии 0.5.0: README.md, CHANGELOG.md, package.json и каталоги src/ и server/.',
'WebPhotoShoop. Концепция проекта. docs/01-концепция.md.',
'WebPhotoShoop. Стратегия тестирования. docs/05-тестирование.md.',
'WebPhotoShoop. Матрица совместимости версии 0.1.0 и дополнение к версии 0.3. docs/05-совместимость.md.',
'WebPhotoShoop. Описание авторизации и сессий. docs/07-авторизация.md.',
'WHATWG. HTML Living Standard: Canvas element. https://html.spec.whatwg.org/multipage/canvas.html (дата обращения: 3 декабря 2026 г.).',
'Mozilla. MDN Web Docs: HTMLCanvasElement.toBlob(). https://developer.mozilla.org/docs/Web/API/HTMLCanvasElement/toBlob (дата обращения: 3 декабря 2026 г.).',
'Node.js. Crypto API: scrypt. https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback (дата обращения: 3 декабря 2026 г.).',
'OWASP Foundation. Password Storage Cheat Sheet. https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html (дата обращения: 3 декабря 2026 г.).'
]
for i,s in enumerate(sources,1):
    p=para(f'{i}. {s}',WD_ALIGN_PARAGRAPH.LEFT,spacing=1.15,first=False); p.paragraph_format.left_indent=Inches(.25); p.paragraph_format.first_line_indent=Inches(-.25); p.paragraph_format.space_after=Pt(5)

# Document metadata
doc.core_properties.title='Итоговый отчёт — WebPhotoShoop'
doc.core_properties.subject='Веб-редактор растровых изображений'
doc.core_properties.author='Зиновьев Виталий; Поляков Иван'
doc.core_properties.keywords='WebPhotoShoop, обработка изображений, отчёт'
doc.core_properties.comments='Оформление основано на предоставленном отчёте-образце.'
target=OUT/'Итоговый отчёт WebPhotoShoop.docx'
doc.save(target)
print(target)
print('bytes',target.stat().st_size,'paragraphs',len(doc.paragraphs),'tables',len(doc.tables),'inline_shapes',len(doc.inline_shapes))
