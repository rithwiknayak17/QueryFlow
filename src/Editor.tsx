import {useLayoutEffect,useRef} from 'react'
import {EditorView, Decoration, lineNumbers, keymap, drawSelection, highlightSpecialChars,placeholder} from '@codemirror/view'
import {EditorState,Compartment} from '@codemirror/state'
import {sql,SQLite} from '@codemirror/lang-sql'
import {defaultKeymap,history,historyKeymap,indentWithTab} from '@codemirror/commands'
import {autocompletion,completionKeymap,closeBrackets,closeBracketsKeymap} from '@codemirror/autocomplete'
import {syntaxHighlighting,HighlightStyle,bracketMatching} from '@codemirror/language'
import {tags as t} from '@lezer/highlight'
import type {Step,Table} from './engine'
const colors=HighlightStyle.define([
  {tag:t.keyword,color:'var(--keyword)',fontWeight:'600'},
  {tag:[t.string,t.special(t.string)],color:'var(--green)'},
  {tag:[t.number,t.bool],color:'var(--number)'},
  {tag:[t.standard(t.name),t.typeName,t.function(t.variableName)],color:'var(--blue)'},
  {tag:[t.comment],color:'var(--muted)',fontStyle:'italic'}
])
const focus=new Compartment(),language=new Compartment()
export default function Editor({value,onChange,step,tables,run}:{value:string,onChange:(s:string)=>void,step?:Step,tables:Table[],run:()=>void}){
  const container=useRef<HTMLDivElement>(null),view=useRef<EditorView|null>(null)
  const execute=useRef(run)
  execute.current=run
  useLayoutEffect(()=>{
    const editor=new EditorView({parent:container.current!,state:EditorState.create({doc:value,extensions:[
      history(),lineNumbers(),drawSelection(),highlightSpecialChars(),bracketMatching(),closeBrackets(),autocompletion(),syntaxHighlighting(colors),placeholder('Write your SQL here…'),
      language.of([]),focus.of([]),
      EditorView.contentAttributes.of({'aria-label':'SQL query',spellcheck:'false'}),
      keymap.of([{key:'Mod-Enter',run:()=>{execute.current();return true}},...closeBracketsKeymap,...completionKeymap,...defaultKeymap,...historyKeymap,indentWithTab]),
      EditorView.updateListener.of(u=>{if(u.docChanged)onChange(u.state.doc.toString())})
    ]})})
    view.current=editor
    return ()=>editor.destroy()
  },[])
  useLayoutEffect(()=>{
    view.current!.dispatch({effects:language.reconfigure(sql({dialect:SQLite,schema:Object.fromEntries(tables.map(t=>[t.name,t.cols]))}))})
  },[tables])
  useLayoutEffect(()=>{
    const editor=view.current!
    if(value!==editor.state.doc.toString())editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:value}})
    const doc=editor.state.doc
    if(!step||step.start>doc.length){editor.dispatch({effects:focus.reconfigure([])});return}
    const first=doc.lineAt(step.start),end=doc.lineAt(Math.min(step.start+Math.max(0,step.clause.length-1),doc.length))
    const ranges=[]
    for(let i=first.number;i<=end.number;i++)ranges.push(Decoration.line({class:'executing'}).range(doc.line(i).from))
    editor.dispatch({effects:[focus.reconfigure(EditorView.decorations.of(Decoration.set(ranges))),EditorView.scrollIntoView(first.from,{y:'nearest'})]})
  },[value,step])
  return <div className="editor" ref={container}/>
}
