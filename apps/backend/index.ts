#!/user/bin/env bun 
import { Command  } from "commander";
const program= new Command()

program
    .name("pie")
    .description("A learning focused ai agent")
    .version("0.1.0")
    .argument("<prompt>", "What you want pie to do")
    .action((prompt:string)=> {
        console.log(`pie heard ${prompt}`)
    })

program.parse()